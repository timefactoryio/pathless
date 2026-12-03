package zero

import (
	"fmt"
	"mime"
	"net/http"
	"time"
)

type Zero interface {
	Input(string) (N, error)
	Output(...N) []N
	Frame(*One) (*One, error)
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

func (z *zero) Frame(entry *One) (*One, error) {
	if entry == nil {
		return nil, fmt.Errorf("frame: missing entry")
	}
	if typ, _, err := mime.ParseMediaType(entry.Meta["type"]); err != nil || typ != "text/html" {
		return nil, fmt.Errorf("frame %q: expected text/html, got %q", entry.Meta["name"], entry.Meta["type"])
	}
	if _, ok := entry.Meta["tag"]; !ok {
		entry.Meta["tag"] = "frame"
	}
	return entry, nil
}
