// Command design serves /v1/design, on its own or as a plugin of the cloud host.
package main

import (
	"fmt"
	"os"

	_ "hanzo.ai/cloud/runtime"
	"hanzo.ai/cloud/sdk"
	"hanzo.ai/design/api"
)

func main() {
	if err := cloud.Listen([]cloud.Plugin{{
		Name:       "design",
		Price:      cloud.Free,
		Use:        design.Use,
		Shutdown:   design.Shutdown,
		OwnsHealth: true,
	}}, []string{"design"}); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
