package tunnel

import (
	"encoding/json"
	"errors"
	"reflect"
	"strings"
	"testing"

	"gozar/pkg/catalog"
)

func TestReadSystemdStatusUptime(t *testing.T) {
	rows := readSystemdStatus(`ActiveState=active
ActiveEnterTimestampMonotonic=24999999
Id=gozar@new.service

Id=gozar@old.service
ActiveState=active
ActiveEnterTimestampMonotonic=17300000

Id=gozar@inactive.service
ActiveEnterTimestampMonotonic=12300000
ActiveState=inactive

Id=gozar@future.service
ActiveState=active
ActiveEnterTimestampMonotonic=25000001

Id=gozar@missing.service
ActiveState=active

Id=gozar@invalid.service
ActiveState=active
ActiveEnterTimestampMonotonic=invalid

Id=gozar@unset.service
ActiveState=active
ActiveEnterTimestampMonotonic=0
`, 25_000_000)
	for name, want := range map[string]uint64{"new": 0, "old": 7} {
		state := rows["gozar@"+name+".service"]
		if state.UptimeSec == nil || *state.UptimeSec != want {
			t.Fatalf("%s uptime = %v, want %d seconds", name, state.UptimeSec, want)
		}
	}
	for _, name := range []string{"inactive", "future", "missing", "invalid", "unset"} {
		state := rows["gozar@"+name+".service"]
		if state.UptimeSec != nil {
			t.Fatalf("%s uptime = %d, want unknown", name, *state.UptimeSec)
		}
	}
	for name, want := range map[string]bool{"new": true, "inactive": false} {
		payload, err := json.Marshal(rows["gozar@"+name+".service"])
		if err != nil {
			t.Fatal(err)
		}
		if strings.Contains(string(payload), `"uptime_sec":0`) != want {
			t.Fatalf("%s payload = %s, expected zero uptime presence %v", name, payload, want)
		}
	}
}

func TestGetStatusesWithUptimeUsesOneBatch(t *testing.T) {
	originalRun, originalTraffic := Run, TrafficDir
	TrafficDir = t.TempDir()
	t.Cleanup(func() { Run, TrafficDir = originalRun, originalTraffic })
	var calls [][]string
	Run = func(command string, args ...string) (string, error) {
		calls = append(calls, append([]string{command}, args...))
		return `Id=gozar-engine@ir-2.service
ActiveState=failed
ActiveEnterTimestampMonotonic=42

Id=gozar@ir-1.service
ActiveState=active
ActiveEnterTimestampMonotonic=0`, errors.New("exit status 1")
	}
	tunnels := []catalog.TunnelConfig{
		{Name: "ir-1", Method: "gre"},
		{Name: "ir-2", Method: "dtls-1.3"},
		{Name: "ir-3", Method: "gre"},
	}
	states := GetStatusesWithUptime(tunnels)
	wantCall := []string{"systemctl", "show", "--property=Id,ActiveState,ActiveEnterTimestampMonotonic", "--",
		"gozar@ir-1.service", "gozar-engine@ir-2.service", "gozar@ir-3.service"}
	if !reflect.DeepEqual(calls, [][]string{wantCall}) {
		t.Fatalf("systemctl calls = %q, want one batch %q", calls, wantCall)
	}
	for i, want := range []string{"active", "failed", "unknown"} {
		if states[i].Service != want || states[i].UptimeSec != nil {
			t.Errorf("status %d = %+v, want %s with no uptime", i, states[i], want)
		}
	}
}
