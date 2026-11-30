package zero

import (
	"fmt"
	"maps"
	"mime"
	"net/http"
	"time"

	"github.com/timefactoryio/pathless/fx"
)

type Zero interface {
	Input(string) (N, error)
	Output() map[string]N
	Public(N) error
	Load(string) (N, error)
	Pathless() *One
	Frame(uri, tag string) error
	Frames() N
}

type zero struct {
	pathless *One
	frames   N
	output   map[string]N
	client   *http.Client
}

func NewZero(path string) Zero {
	return &zero{
		client: &http.Client{Timeout: 10 * time.Second},
		frames: nil,
		output: make(map[string]N),
		pathless: &One{
			Meta: map[string]string{"name": "pathless", "type": "text/html; charset=utf-8"},
			Data: fx.Pathless(path),
		},
	}
}

func (z *zero) Output() map[string]N {
	return z.output
}

func (z *zero) Pathless() *One {
	return z.pathless
}

func (z *zero) Frames() N {
	return z.frames
}

func (z *zero) Frame(uri, tag string) error {
	entries, err := z.Input(uri)
	if err != nil {
		return err
	}
	if len(entries) != 1 || entries[0] == nil {
		return fmt.Errorf("frame %q: expected a single HTML resource", uri)
	}
	one := entries[0]
	contentType := one.Meta["type"]
	if typ, _, err := mime.ParseMediaType(contentType); err != nil || typ != "text/html" {
		return fmt.Errorf("entry %q: expected text/html, got %q", one.Meta["name"], contentType)
	}
	meta := maps.Clone(one.Meta)
	meta["tag"] = tag
	z.frames = append(z.frames, &One{Meta: meta, Data: one.Data})
	return nil
}
