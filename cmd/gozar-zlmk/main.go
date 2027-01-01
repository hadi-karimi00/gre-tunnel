package main

import (
	"context"
	"flag"
	"fmt"
	"log"
	"os"
	"os/signal"
	"syscall"

	"gozar/internal/zlmk/config"
	"gozar/internal/zlmk/health"
	"gozar/internal/zlmk/transport"
)

func main() {
	cfgPath := flag.String("c", "", "path to JSON config file")
	showVer := flag.Bool("version", false, "print version and exit")
	flag.Parse()

	if *showVer {
		fmt.Printf("zlmk-tunnel v%s (pure-Go clean-room Zero-HoL tunnel core)\n", config.Version)
		return
	}
	if *cfgPath == "" {
		fmt.Fprintln(os.Stderr, "usage: zlmk-tunnel -c /etc/gozar/zlmk/NAME/config.json | -version")
		os.Exit(1)
	}

	cfg, err := config.Load(*cfgPath)
	if err != nil {
		log.Fatalf("config error: %v", err)
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	stats := health.NewStats()
	health.StartPMTUMonitor(ctx, cfg.PMTUCheckPeer, stats)

	if err := transport.Run(ctx, cfg, stats); err != nil {
		log.Fatalf("engine exited with error: %v", err)
	}
}
