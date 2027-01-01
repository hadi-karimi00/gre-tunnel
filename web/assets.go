// Package web embeds the two standalone guides and Gozar network view.
package web

import "embed"

//go:embed guide*.html guide*.js methods.js link.js style.css panel.css font.woff2 routes.css routes.js
var Guide embed.FS
