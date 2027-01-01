package webpanel

import (
	"fmt"
	"gozar/pkg/catalog"
	"net/http"
	"path/filepath"
	"testing"
)

func TestLocalView(t *testing.T) {
	c, st, _ := setup(t)
	old := tasksPath
	tasksPath, _ = filepath.Abs("../../tasks.py")
	t.Cleanup(func() { tasksPath = old })
	c.login(st.PanelCode)
	res, data := c.do("POST", "/local", map[string]any{"op": "state", "data": map[string]string{}})
	if res.StatusCode != 200 || data["result"] == nil {
		t.Fatalf("inventory %d %v", res.StatusCode, data)
	}
	for _, op := range []string{"shell", "../invalid", ""} {
		res, _ = c.do("POST", "/local", map[string]string{"op": op})
		if res.StatusCode != 400 {
			t.Fatalf("invalid op %d", res.StatusCode)
		}
	}
}

func TestGozarPairMatrix(t *testing.T) {
	count := 0
	for _, m := range catalog.Methods {
		if m.Legacy {
			continue
		}
		for _, reverse := range []bool{false, true} {
			if !m.Available(reverse) {
				continue
			}
			count++
			t.Run(fmt.Sprintf("%s/reverse=%t", m.Name, reverse), func(t *testing.T) {
				c, st, _ := setup(t)
				c.login(st.PanelCode)
				payload := map[string]any{"name": "link1", "role": "iran", "method": m.Name, "local_ip": "192.0.2.10", "remote_ip": "198.51.100.20", "reverse": reverse, "ports": []string{"50758=50758"}, "profile": "auto"}
				res, out := c.do("POST", "/api/tunnels", payload)
				if res.StatusCode >= 300 {
					t.Fatalf("create %d %v", res.StatusCode, out["error"])
				}
				store, err := catalog.LoadStore(st.Dir)
				if err != nil || len(store.Tunnels) != 1 {
					t.Fatal("missing local state", err)
				}
				cfg := store.Tunnels[0]
				link, err := catalog.EncodeSetupLink(cfg)
				if err != nil {
					t.Fatal(err)
				}
				other, err := catalog.DecodeSetupLink(link)
				if err != nil || other.Role != "kharej" || other.Method != m.Name || other.LocalIP != cfg.RemoteIP || other.RemoteIP != cfg.LocalIP || other.Reverse != reverse {
					t.Fatalf("pair %v", err)
				}
				for _, action := range []string{"stop", "start", "restart"} {
					r, x := c.do("POST", "/api/tunnels/link1/"+action, nil)
					if r.StatusCode >= 300 {
						t.Fatalf("%s %d %v", action, r.StatusCode, x["error"])
					}
				}
				res, _ = c.do(http.MethodDelete, "/api/tunnels/link1", nil)
				if res.StatusCode >= 300 {
					t.Fatal("delete", res.StatusCode)
				}
			})
		}
	}
	if count != 31 {
		t.Fatal(count)
	}
}
