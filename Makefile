# Makefile for the Fancy Gaps GNOME Shell extension.

UUID    := fancy-gaps@guido.local
SRC     := metadata.json extension.js prefs.js
SCHEMA  := schemas/org.gnome.shell.extensions.fancy-gaps.gschema.xml

# Where user extensions live.
EXT_DIR := $(HOME)/.local/share/gnome-shell/extensions/$(UUID)

# Build artifacts.
BUILD   := build
ZIP     := $(UUID).shell-extension.zip

.PHONY: all build compile-schemas install uninstall enable disable reload prefs logs zip clean

all: build

## Compile the GSettings schema (required before the extension can read settings).
compile-schemas:
	glib-compile-schemas schemas/

## Assemble an installable copy of the extension under ./build/$(UUID).
build: compile-schemas
	rm -rf $(BUILD)
	mkdir -p $(BUILD)/$(UUID)/schemas
	cp $(SRC) $(BUILD)/$(UUID)/
	cp $(SCHEMA) $(BUILD)/$(UUID)/schemas/
	cp schemas/gschemas.compiled $(BUILD)/$(UUID)/schemas/ 2>/dev/null || true
	@echo "Built $(BUILD)/$(UUID)"

## Install (copy) the extension into the user's extensions directory.
install: build
	rm -rf "$(EXT_DIR)"
	mkdir -p "$(EXT_DIR)"
	cp -r $(BUILD)/$(UUID)/. "$(EXT_DIR)/"
	@echo "Installed to $(EXT_DIR)"
	@echo "Now run: make enable   (then log out/in on Wayland, or 'make reload' on Xorg)"

## Remove the installed extension.
uninstall:
	rm -rf "$(EXT_DIR)"
	@echo "Removed $(EXT_DIR)"

## Enable / disable via gnome-extensions CLI.
enable:
	gnome-extensions enable $(UUID)

disable:
	gnome-extensions disable $(UUID)

## Restart GNOME Shell on Xorg (no-op-ish on Wayland — log out instead).
reload:
	@if [ "$(XDG_SESSION_TYPE)" = "x11" ]; then \
		busctl --user call org.gnome.Shell /org/gnome/Shell org.gnome.Shell Eval s 'Meta.restart("Reloading…")' >/dev/null 2>&1 || \
		killall -HUP gnome-shell; \
		echo "Reloaded GNOME Shell."; \
	else \
		echo "Wayland session: log out and back in to reload the shell."; \
	fi

## Open the preferences dialog.
prefs:
	gnome-extensions prefs $(UUID)

## Tail the shell journal, filtered to this extension.
logs:
	journalctl -f -o cat /usr/bin/gnome-shell | grep --line-buffered -i "fancy-gaps\|Fancy Gaps" || \
	journalctl -f -o cat /usr/bin/gnome-shell

## Produce a distributable zip (e.g. for extensions.gnome.org).
zip: build
	gnome-extensions pack \
		--force \
		--extra-source=prefs.js \
		--schema=$(SCHEMA) \
		--out-dir=. \
		$(BUILD)/$(UUID) 2>/dev/null || \
	( cd $(BUILD)/$(UUID) && zip -r ../../$(ZIP) . )
	@echo "Created $(ZIP)"

## Remove build artifacts.
clean:
	rm -rf $(BUILD) $(ZIP) schemas/gschemas.compiled
	@echo "Cleaned."
