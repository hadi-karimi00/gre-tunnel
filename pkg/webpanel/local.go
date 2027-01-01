package webpanel

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"mime"
	"net/http"
	"os/exec"
	"path"
	"strings"
	"time"

	"gozar/web"
)

var tasksPath = "/opt/gozar/tasks.py"

// Local network actions share the same login, CSRF check and lifecycle lock.
// Only the fixed helper is executable. Secrets never go in the argument vector.
func (s *Server) localAction(w http.ResponseWriter, r *http.Request) {
	raw, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 32768))
	var input struct {
		Op string `json:"op"`
	}
	if err != nil || json.Unmarshal(raw, &input) != nil || input.Op == "" {
		writeError(w, 400, errLocalInput{})
		return
	}
	switch input.Op {
	case "state", "status", "preview", "ping", "speed", "test", "pair":
	case "create", "import", "start", "stop", "delete", "listen":
		s.mu.Lock()
		defer s.mu.Unlock()
	default:
		writeError(w, 400, errLocalInput{})
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 100*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, "/usr/bin/python3", "-EsB", tasksPath)
	cmd.Stdin = bytes.NewReader(raw)
	out, err := cmd.Output()
	if err != nil || !json.Valid(out) {
		writeJSON(w, 503, map[string]string{"error": "Local tools unavailable. Check /opt/gozar and Python 3."})
		return
	}
	var reply struct {
		Error string `json:"error"`
	}
	if json.Unmarshal(out, &reply) != nil {
		writeError(w, 500, errLocalInput{})
		return
	}
	w.Header().Set("Content-Type", "application/json")
	if reply.Error != "" {
		w.WriteHeader(400)
	}
	w.Write(out)
}

type errLocalInput struct{}

func (errLocalInput) Error() string { return "Invalid local operation" }

func serveGuide(w http.ResponseWriter, r *http.Request) bool {
	if r.Method != "GET" {
		return false
	}
	name := strings.TrimPrefix(r.URL.Path, "/")
	if name == "" || strings.Contains(name, "/") {
		return false
	}
	data, err := web.Guide.ReadFile(name)
	if err != nil {
		return false
	}
	w.Header().Set("Content-Type", mime.TypeByExtension(path.Ext(name)))
	w.Write(data)
	return true
}
