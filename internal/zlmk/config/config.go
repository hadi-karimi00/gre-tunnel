package config

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"strconv"
	"strings"
)

const Version = "2.0.0"

// PortForward represents a single relay port mapping (e.g. "40001=10401/both").
type PortForward struct {
	ListenPort uint16
	TargetPort uint16
	Proto      string // "tcp", "udp", "both"
}

// Config is the complete JSON schema for both Iran (relay/server) and Foreign (delivery/client) nodes.
type Config struct {
	UserBind  string `json:"user_bind"`
	Mode      string `json:"mode"`      // "iran" or "foreign"
	Direction string `json:"direction"` // "reverse" (foreign dials iran) or "direct" (iran dials foreign)
	Transport string `json:"transport"` // "wssnomux" (default, TLS 1.3 + WS upgrade), "tlsnomux" (TLS 1.3), "aead" (AES-256-GCM)

	ListenAddr string `json:"listen_addr"` // Listening side address, e.g. "0.0.0.0:8445"
	RemoteAddr string `json:"remote_addr"` // Dialing side target, e.g. "192.0.2.10:8445"

	// Security & Stealth
	Token     string `json:"token"`      // Pre-shared secret (NEVER transmitted on the wire)
	SNI       string `json:"sni"`        // TLS ServerName / HTTP Host
	WSPath    string `json:"ws_path"`    // WebSocket upgrade path (default "/cdn-edge-sync")
	UserAgent string `json:"user_agent"` // Browser User-Agent for WebSocket upgrade

	TLSFragment bool `json:"tls_fragment"` // Split TLS ClientHello into small chunks on dialing side
	FragMin     int  `json:"frag_min"`     // Min ClientHello fragment bytes (default 10)
	FragMax     int  `json:"frag_max"`     // Max ClientHello fragment bytes (default 24)
	Pad         bool `json:"pad"`          // Enable random handshake padding

	// Zero-HoL Pool Tuning
	PoolMinIdle    int `json:"pool_min_idle"`     // Pre-warmed idle connections kept ready (default 32)
	PoolMaxIdle    int `json:"pool_max_idle"`     // Max idle pool capacity on listener (default 96)
	IdleMaxAgeSec  int `json:"idle_max_age_sec"`  // Recycle idle sockets older than N seconds (default 120)
	KeepaliveSec   int `json:"keepalive_sec"`     // Idle ping interval in seconds (default 10)
	UDPStaleDropMs int `json:"udp_stale_drop_ms"` // Drop queued UDP packets older than N ms (default 500)

	// Port Forwarding & Delivery
	TargetHost string   `json:"target_host"` // Foreign delivery host (default "127.0.0.1" with 127.x rotation)
	Ports      []string `json:"ports"`       // Iran relay ports: "40001=10401", "51820/udp", "443=10443/both"

	PeerCert string `json:"peer_cert"`
	LocalKey string `json:"local_key,omitempty"`
	// Self-Healing PMTU monitor (optional)
	PMTUCheckPeer string `json:"pmtu_check_peer"` // Peer IP to probe PMTU (empty = disabled)
}

func Load(path string) (*Config, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	var cfg Config
	if err := json.Unmarshal(raw, &cfg); err != nil {
		return nil, fmt.Errorf("parse config: %w", err)
	}
	cfg.ApplyDefaults()
	if err := cfg.Validate(); err != nil {
		return nil, err
	}
	return &cfg, nil
}

func (c *Config) ApplyDefaults() {
	if c.Direction == "" {
		c.Direction = "reverse"
	}
	if c.Transport == "" {
		c.Transport = "wssnomux"
	}
	if c.SNI == "" {
		c.SNI = "peer.gozar.invalid"
	}
	if c.WSPath == "" {
		c.WSPath = "/cdn-edge-sync"
	}
	if c.UserAgent == "" {
		c.UserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36"
	}
	if c.PoolMinIdle <= 0 {
		c.PoolMinIdle = 32
	}
	if c.PoolMaxIdle <= 0 {
		c.PoolMaxIdle = 96
	}
	if c.IdleMaxAgeSec <= 0 {
		c.IdleMaxAgeSec = 120
	}
	if c.KeepaliveSec <= 0 {
		c.KeepaliveSec = 10
	}
	if c.UDPStaleDropMs <= 0 {
		c.UDPStaleDropMs = 500
	}
	if c.FragMin <= 0 {
		c.FragMin = 10
	}
	if c.FragMax <= c.FragMin {
		c.FragMax = c.FragMin + 14
	}
	if c.TargetHost == "" {
		c.TargetHost = "127.0.0.1"
	}
}

func (c *Config) Validate() error {
	if c.UserBind != "127.0.0.1" && c.UserBind != "0.0.0.0" {
		return errors.New("invalid user bind address")
	}
	if c.Mode != "iran" && c.Mode != "foreign" {
		return errors.New("mode must be 'iran' or 'foreign'")
	}
	if c.Direction != "reverse" && c.Direction != "direct" {
		return errors.New("direction must be 'reverse' or 'direct'")
	}
	switch c.Transport {
	case "wssnomux", "tlsnomux", "aead":
	default:
		return fmt.Errorf("unsupported transport %q (use wssnomux, tlsnomux, or aead)", c.Transport)
	}
	if len(c.Token) < 32 {
		return errors.New("token must be at least 32 characters")
	}
	if c.IsCarrierListener() && c.ListenAddr == "" {
		return errors.New("listen_addr is required on the listening end")
	}
	if !c.IsCarrierListener() && c.RemoteAddr == "" {
		return errors.New("remote_addr is required on the dialing end")
	}
	if len(c.Ports) == 0 {
		return errors.New("ports list must not be empty in iran mode")
	}
	if c.PoolMinIdle > 128 || c.PoolMaxIdle > 256 || c.PoolMaxIdle < c.PoolMinIdle {
		return errors.New("invalid pool")
	}
	if c.Transport != "aead" && (c.PeerCert == "" || (c.IsCarrierListener() && c.LocalKey == "")) {
		return errors.New("missing TLS identity")
	}
	if _, err := c.ParsePorts(); err != nil {
		return err
	}
	return nil
}

// IsCarrierListener returns true when this node listens for incoming carrier sockets.
// Reverse: Iran listens, Foreign dials. Direct: Foreign listens, Iran dials.
func (c *Config) IsCarrierListener() bool {
	return (c.Mode == "iran" && c.Direction == "reverse") || (c.Mode == "foreign" && c.Direction == "direct")
}

func (c *Config) ParsePorts() ([]PortForward, error) {
	out := make([]PortForward, 0, len(c.Ports))
	for _, spec := range c.Ports {
		s := strings.TrimSpace(spec)
		if s == "" {
			continue
		}
		proto := "tcp"
		if idx := strings.IndexByte(s, '/'); idx != -1 {
			proto = strings.ToLower(strings.TrimSpace(s[idx+1:]))
			s = strings.TrimSpace(s[:idx])
		}
		if proto != "tcp" && proto != "udp" && proto != "both" {
			return nil, fmt.Errorf("invalid proto in port spec %q", spec)
		}
		parts := strings.Split(s, "=")
		lp, err := strconv.Atoi(strings.TrimSpace(parts[0]))
		if err != nil || lp <= 0 || lp > 65535 {
			return nil, fmt.Errorf("invalid listen port in %q", spec)
		}
		tp := lp
		if len(parts) == 2 {
			tp, err = strconv.Atoi(strings.TrimSpace(parts[1]))
			if err != nil || tp <= 0 || tp > 65535 {
				return nil, fmt.Errorf("invalid target port in %q", spec)
			}
		} else if len(parts) > 2 {
			return nil, fmt.Errorf("malformed port spec %q", spec)
		}
		out = append(out, PortForward{ListenPort: uint16(lp), TargetPort: uint16(tp), Proto: proto})
	}
	return out, nil
}
