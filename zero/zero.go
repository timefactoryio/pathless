package zero

import (
	"bytes"
	"fmt"
	"mime"
	"net/http"
	"strings"
	"text/template"
	"time"
)

type Zero interface {
	Input(string) (N, error)
	Output(...N) []N
	Frame(string) (*One, error)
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

func (z *zero) Output(inputs ...N) []N {
	z.public = append(z.public, inputs...)
	return z.public
}

func (z *zero) Frame(uri string) (*One, error) {
	entries, err := z.Input(uri)
	if err != nil {
		return nil, err
	}
	entry := entries[0]
	if typ, _, err := mime.ParseMediaType(entry.Meta["type"]); err != nil || typ != "text/html" {
		return nil, fmt.Errorf("frame %q: expected text/html, got %q", entry.Meta["name"], entry.Meta["type"])
	}
	entry.Meta["tag"] = "frame"
	return entry, nil
}

func (z *zero) Frames(frames ...*One) N {
	for _, entry := range frames {
		if entry == nil {
			panic("frame: missing entry")
		}
		name := entry.Meta["name"]
		values := make(map[string]string)
		for key, value := range entry.Meta {
			if key, ok := strings.CutPrefix(key, "."); ok {
				values[key] = value
			}
		}
		tmpl, err := template.New(name).Option("missingkey=error").Parse(string(entry.Data))
		if err != nil {
			panic(fmt.Errorf("parse frame %q: %w", name, err))
		}
		var data bytes.Buffer
		if err := tmpl.Execute(&data, values); err != nil {
			panic(fmt.Errorf("execute frame %q: %w", name, err))
		}
		entry.Data = data.Bytes()
		for key := range values {
			delete(entry.Meta, "."+key)
		}
		z.frames = append(z.frames, entry)
	}
	return z.frames
}
