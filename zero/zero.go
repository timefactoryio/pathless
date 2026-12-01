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
	Output(N) error
	Frame(string, ...map[string]string) error
	Frames() N
	Public() []N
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
	}
}

func (z *zero) Frames() N {
	return z.frames
}

func (z *zero) Public() []N {
	return z.public
}

func (z *zero) Frame(uri string, metadata ...map[string]string) error {
	if len(metadata) > 1 {
		return fmt.Errorf("frame: expected at most one metadata map, got %d", len(metadata))
	}
	entries, err := z.Input(uri)
	if err != nil {
		return err
	}
	for _, entry := range entries {
		if typ, _, err := mime.ParseMediaType(entry.Meta["type"]); err == nil && typ == "text/html" {
			entry.Meta["tag"] = "frame"
			if len(metadata) == 1 {
				maps.Copy(entry.Meta, metadata[0])
			}
			z.frames = append(z.frames, entry)
		}
	}
	return nil
}

func (z *zero) Output(n N) error {
	if len(n) == 0 || n[0] == nil {
		return fmt.Errorf("output: missing first entry")
	}
	_, ok := n[0].Meta["name"]
	if !ok {
		return fmt.Errorf("output: first entry is missing name metadata")
	}
	z.public = append(z.public, n)
	return nil
}
