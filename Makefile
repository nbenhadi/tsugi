VERSION := $(shell node -p "require('./package.json').version")
IMAGE := tsugi
REVISION := $(shell git rev-parse --short HEAD)
ARCHIVE := artifacts/tsugi.tar.gz

.DEFAULT_GOAL := help
.PHONY: help check build run image save clean

help: ## list the commands
	@awk -F":.*## " '/^[a-z-]+:.*## /{printf "%-8s%s\n", $$1, $$2}' $(MAKEFILE_LIST)

check: ## types, lint, format and tests
	pnpm lint:types
	pnpm lint
	pnpm exec prettier --check .
	pnpm test

build: ## bundle to dist
	TSUGI_REVISION=$(REVISION) pnpm build

run: build ## run locally, read only, with the settings of .env
	@test -f .env || { echo "missing .env, copy .env.example"; exit 1; }
	TSUGI_DRY_RUN=true node --env-file=.env dist/bin.js start

image: ## build the docker image, tagged with the version and latest
	docker build --build-arg REVISION=$(REVISION) -t $(IMAGE):$(VERSION) -t $(IMAGE):latest .

save: image ## write the image to the archive
	mkdir -p artifacts
	docker save $(IMAGE):$(VERSION) $(IMAGE):latest | gzip > $(ARCHIVE)

clean: ## remove dist and artifacts
	rm -rf dist artifacts
