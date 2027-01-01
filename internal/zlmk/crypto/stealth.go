package crypto

import (
	"crypto/rand"
	"net"
	"sync"
	"time"
)

type FragConn struct {
	net.Conn
	minChunk int
	maxChunk int
	done     bool
	mu       sync.Mutex
}

func NewFragConn(c net.Conn, minChunk, maxChunk int) *FragConn {
	if minChunk < 4 {
		minChunk = 10
	}
	if maxChunk <= minChunk {
		maxChunk = minChunk + 14
	}
	return &FragConn{Conn: c, minChunk: minChunk, maxChunk: maxChunk}
}

func randIntRange(minVal, maxVal int) int {
	if maxVal <= minVal {
		return minVal
	}
	var b [1]byte
	_, _ = rand.Read(b[:])
	return minVal + int(b[0])%(maxVal-minVal+1)
}

func (f *FragConn) Write(p []byte) (int, error) {
	f.mu.Lock()
	if f.done || len(p) < 6 || p[0] != 0x16 || p[1] != 0x03 {
		f.done = true
		f.mu.Unlock()
		return f.Conn.Write(p)
	}
	f.done = true
	f.mu.Unlock()

	written := 0
	for written < len(p) {
		sz := randIntRange(f.minChunk, f.maxChunk)
		if written+sz > len(p) {
			sz = len(p) - written
		}
		n, err := f.Conn.Write(p[written : written+sz])
		written += n
		if err != nil {
			return written, err
		}
		if written < len(p) {
			time.Sleep(time.Duration(randIntRange(1, 4)) * time.Millisecond)
		}
	}
	return written, nil
}
