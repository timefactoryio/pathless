package pathless

import (
	"fmt"

	"github.com/timefactoryio/pathless/one"
	"github.com/timefactoryio/pathless/zero"
)

type Pathless struct {
	zero.Zero
	one.One
	pathless string
	path     string
}

func NewPathless(args ...string) *Pathless {
	p := &Pathless{
		pathless: "*",
		path:     "http://localhost:1001",
	}
	switch len(args) {
	case 0:
	case 2:
		p.pathless = "https://" + args[0]
		p.path = "https://" + args[1]
	default:
		panic(fmt.Sprintf(
			"pathless.NewPathless: expected 0 or 2 arguments, got %d",
			len(args),
		))
	}
	p.Zero = zero.NewZero(p.path)
	p.One = one.NewOne(p.pathless, p.Zero)
	return p
}
