package zero

import (
	"fmt"
	"maps"
	"mime"
	"net/http"
	"time"
)

type Zero interface {
	Input(string) (N, error)
	Output(...N) []N
	Frame(string, ...map[string]string) (*One, error)
	Frames(...*One) N
}

type zero struct {
	client *http.Client
	public []N
	frames N
}

func NewZero() Zero {
	return &zero{
		client: &http.Client{Timeout: 10 * time.Second},
		public: make([]N, 0),
		frames: make(N, 0),
	}
}

func (z *zero) Frames(frames ...*One) N {
	z.frames = append(z.frames, frames...)
	return z.frames
}

func (z *zero) Output(entries ...N) []N {
	z.public = append(z.public, entries...)
	return z.public
}

func (z *zero) Frame(uri string, metadata ...map[string]string) (*One, error) {
	if len(metadata) > 1 {
		return nil, fmt.Errorf("frame: expected at most one metadata map, got %d", len(metadata))
	}
	entries, err := z.Input(uri)
	if err != nil {
		return nil, err
	}
	entry := entries[0]
	if typ, _, err := mime.ParseMediaType(entry.Meta["type"]); err != nil || typ != "text/html" {
		return nil, fmt.Errorf("frame %q: expected text/html, got %q", uri, entry.Meta["type"])
	}
	entry.Meta["tag"] = "frame"
	if len(metadata) == 1 {
		maps.Copy(entry.Meta, metadata[0])
	}
	return entry, nil
}
