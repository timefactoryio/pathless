package zero

import (
	"os"
	"path/filepath"
	"testing"
)

func TestFrameLoadsWithoutRegistering(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "first.html")
	if err := os.WriteFile(path, []byte("<p>first</p>"), 0600); err != nil {
		t.Fatal(err)
	}
	z := NewZero()
	frame, err := z.Frame(path, map[string]string{"tag": "panel"})
	if err != nil {
		t.Fatal(err)
	}
	if frame.Meta["tag"] != "panel" || string(frame.Data) != "<p>first</p>" {
		t.Fatal("expected HTML resource with overridden tag")
	}
	if len(z.Frames()) != 0 {
		t.Fatal("loading a frame must not register it")
	}
	frame, err = z.Frame(path)
	if err != nil {
		t.Fatal(err)
	}
	if frame.Meta["tag"] != "frame" {
		t.Fatal("expected default frame tag")
	}
}

func TestFramesAppendsAndReturnsCollection(t *testing.T) {
	z := NewZero()
	first := &One{Meta: map[string]string{"tag": "frame"}, Data: []byte("first")}
	second := &One{Meta: map[string]string{"tag": "panel"}, Data: []byte("second")}
	frames := z.Frames(first)
	if len(frames) != 1 || frames[0] != first {
		t.Fatal("expected the registered frame")
	}
	frames = z.Frames(second)
	if len(frames) != 2 || frames[0] != first || frames[1] != second {
		t.Fatal("expected frames in registration order")
	}
	first.Data = []byte("rendered")
	got := z.Frames()
	if len(got) != 2 || got[0] != first || got[1] != second || string(got[0].Data) != "rendered" {
		t.Fatal("getter must return the registered frame pointers without appending")
	}
}

func TestOutputAppendsAndReturnsCollections(t *testing.T) {
	z := NewZero()
	first := N{{Meta: map[string]string{"name": "first"}}}
	second := N{{Meta: map[string]string{"name": "second"}}}
	third := N{{Meta: map[string]string{"name": "third"}}}
	output := z.Output(first)
	if len(output) != 1 || output[0][0] != first[0] {
		t.Fatal("expected the first output collection")
	}
	output = z.Output(second, third)
	if len(output) != 3 || output[0][0] != first[0] || output[1][0] != second[0] || output[2][0] != third[0] {
		t.Fatal("expected all output collections in registration order")
	}
	got := z.Output()
	if len(got) != 3 || got[0][0] != first[0] || got[1][0] != second[0] || got[2][0] != third[0] {
		t.Fatal("getter must return registered collections without appending")
	}
}

func TestFrameErrorsDoNotRegisterEntries(t *testing.T) {
	z := NewZero()
	if frames, err := z.Frame("unused", nil, nil); err == nil || frames != nil {
		t.Fatal("expected an error and nil frames for multiple metadata maps")
	}
	if frames, err := z.Frame(filepath.Join(t.TempDir(), "missing.html")); err == nil || frames != nil {
		t.Fatal("expected an error and nil frames for missing input")
	}
	path := filepath.Join(t.TempDir(), "notes.txt")
	if err := os.WriteFile(path, []byte("not HTML"), 0600); err != nil {
		t.Fatal(err)
	}
	if frames, err := z.Frame(path); err == nil || frames != nil {
		t.Fatal("expected an error and nil frames for non-HTML input")
	}
	if len(z.Frames()) != 0 {
		t.Fatal("failed calls must not register frames")
	}
}
