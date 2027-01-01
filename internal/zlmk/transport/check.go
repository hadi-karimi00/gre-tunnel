// The diagnostic socket is private to one service instance. It only runs a
// fixed-size round trip through an authenticated carrier, never a user target.
package transport

import (
	"bytes"
	"context"
	"crypto/rand"
	"fmt"
	"io"
	"net"
	"os"
	"path/filepath"
	"time"
)

const OpCheck byte = 3
const checkSize = 4 * 1024 * 1024

func handleCheck(c net.Conn) {
	c.SetDeadline(time.Now().Add(45 * time.Second))
	var header [2]byte
	if _, err := io.ReadFull(c, header[:]); err != nil {
		return
	}
	var challenge [32]byte
	if _, err := io.ReadFull(c, challenge[:]); err != nil {
		return
	}
	if _, err := c.Write(challenge[:]); err != nil {
		return
	}
	if _, err := io.CopyN(io.Discard, c, checkSize); err != nil {
		return
	}
	if _, err := c.Write([]byte{1}); err != nil {
		return
	}
	io.CopyN(c, rand.Reader, checkSize)
}

func check(c net.Conn) (string, error) {
	defer c.Close()
	c.SetDeadline(time.Now().Add(45 * time.Second))
	var challenge, echo [32]byte
	if _, err := rand.Read(challenge[:]); err != nil {
		return "", err
	}
	start := time.Now()
	if _, err := c.Write(challenge[:]); err != nil {
		return "", err
	}
	if _, err := io.ReadFull(c, echo[:]); err != nil {
		return "", err
	}
	if !bytes.Equal(challenge[:], echo[:]) {
		return "", fmt.Errorf("peer echo mismatch")
	}
	rtt := time.Since(start).Seconds() * 1000
	start = time.Now()
	if _, err := io.CopyN(c, rand.Reader, checkSize); err != nil {
		return "", err
	}
	if _, err := io.ReadFull(c, echo[:1]); err != nil {
		return "", err
	}
	up := checkSize * 8 / time.Since(start).Seconds() / 1e6
	start = time.Now()
	if _, err := io.CopyN(io.Discard, c, checkSize); err != nil {
		return "", err
	}
	down := checkSize * 8 / time.Since(start).Seconds() / 1e6
	return fmt.Sprintf("RTT %.2f ms  •  ↓ %.2f Mbps  •  ↑ %.2f Mbps", rtt, down, up), nil
}

func startCheck(ctx context.Context, get func(byte, uint16) (net.Conn, error)) error {
	dir := os.Getenv("RUNTIME_DIRECTORY")
	if dir == "" {
		return nil
	}
	socket := filepath.Join(dir, "measure.sock")
	if err := os.Remove(socket); err != nil && !os.IsNotExist(err) {
		return err
	}
	l, err := net.Listen("unix", socket)
	if err != nil {
		return err
	}
	go func() { <-ctx.Done(); l.Close() }()
	go func() {
		for {
			req, err := l.Accept()
			if err != nil {
				return
			}
			c, e := get(OpCheck, 0)
			var result string
			if e == nil {
				result, e = check(c)
			}
			if e != nil {
				fmt.Fprintln(req, "ERROR", e)
			} else {
				fmt.Fprintln(req, result)
			}
			req.Close()
		}
	}()
	return nil
}
