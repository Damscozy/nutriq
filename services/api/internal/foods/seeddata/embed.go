// Package seeddata embeds the development food catalogue (see docs/architecture/ADR-004).
package seeddata

import _ "embed"

//go:embed foods.json
var FoodsJSON []byte
