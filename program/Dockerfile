# Anchor toolchain for building and testing the program without a local install.
# Used by scripts/docker.sh. Build once:  docker build -t wax-anchor:0.31.1 .
FROM ubuntu:24.04

ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      curl ca-certificates build-essential pkg-config libssl-dev libudev-dev git bzip2 nodejs npm \
 && npm install -g yarn \
 && rm -rf /var/lib/apt/lists/*

ENV RUSTUP_HOME=/usr/local/rustup \
    CARGO_HOME=/usr/local/cargo \
    PATH=/usr/local/cargo/bin:/root/.local/share/solana/install/active_release/bin:$PATH

RUN curl -sSf https://sh.rustup.rs | sh -s -- -y --profile minimal --default-toolchain stable

ARG SOLANA_VERSION=v2.3.13
RUN sh -c "$(curl -sSfL https://release.anza.xyz/${SOLANA_VERSION}/install)" \
 && solana --version

ARG ANCHOR_VERSION=0.31.1
RUN curl -sSfL -o /usr/local/bin/anchor \
      https://github.com/coral-xyz/anchor/releases/download/v${ANCHOR_VERSION}/anchor-${ANCHOR_VERSION}-x86_64-unknown-linux-gnu \
 && chmod +x /usr/local/bin/anchor \
 && anchor --version

# Ubuntu's Node is 18; the Solana JS libraries need >= 20.18.
ARG NODE_VERSION=22.11.0
RUN curl -sSfL https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-x64.tar.xz \
    | tar -xJ -C /usr/local --strip-components=1 \
 && npm install -g yarn \
 && node --version

WORKDIR /workspace
