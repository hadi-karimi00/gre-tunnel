package webpanel

import (
	"context"
	"crypto/tls"
	"crypto/x509"
	"gozar/pkg/catalog"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"testing"
	"time"
)

func TestPublicIPLogin(t *testing.T) {
	dir := t.TempDir()
	st, err := catalog.LoadStore(dir)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = LoadConfig(dir); err != nil {
		t.Fatal(err)
	}
	code := "import runpy,sys,pathlib; runpy.run_path('../../scripts/panel-access.py')['configure'](pathlib.Path(sys.argv[1]),'192.0.2.10')"
	if out, e := exec.Command("python3", "-c", code, dir).CombinedOutput(); e != nil {
		t.Fatal(e, string(out))
	}
	next, err := catalog.LoadStore(dir)
	if err != nil || next.PanelCode == st.PanelCode {
		t.Fatal("key rotation", err)
	}
	cfg, err := LoadConfig(dir)
	if err != nil || !cfg.Public {
		t.Fatal(err)
	}
	pem, err := os.ReadFile(filepath.Clean(cfg.CertFile))
	if err != nil {
		t.Fatal(err)
	}
	roots := x509.NewCertPool()
	roots.AppendCertsFromPEM(pem)
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	address := ln.Addr().String()
	ln.Close()
	srv := NewServer(dir, address)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	go srv.Serve(ctx)
	client := http.Client{Timeout: 3 * time.Second, Transport: &http.Transport{TLSClientConfig: &tls.Config{RootCAs: roots, ServerName: cfg.Domain}, DialContext: func(ctx context.Context, network, addr string) (net.Conn, error) { return net.Dial("tcp", address) }}}
	var res *http.Response
	for i := 0; i < 30; i++ {
		res, err = client.Get("https://192.0.2.10:9467/")
		if err == nil {
			break
		}
		time.Sleep(20 * time.Millisecond)
	}
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	if res.StatusCode != 200 || res.Request.URL.Path != cfg.BasePath+"/" {
		t.Fatal(res.Status, res.Request.URL)
	}
	cfg.CertFile = ""
	cfg.KeyFile = ""
	if validatePanelConfig(cfg) == nil {
		t.Fatal("public plaintext accepted")
	}
}
