#!/bin/sh
# Builds the engine for iPhones and for the simulator.   apple/ios/core.sh
set -eu
cd "$(dirname "$0")/../.."; v="$(cat VERSION)"; flags="-s -w -X main.version=$v"
one() { # sdk, arch as Go says it, arch as Apple says it, target
  mkdir -p build/ios; sdk="$(xcrun --sdk $1 --show-sdk-path)"
  CGO_ENABLED=1 GOOS=ios GOARCH=$2 CC="$(xcrun --sdk $1 -f clang)" CGO_CFLAGS="-isysroot $sdk -target $3-apple-ios17.0$4" CGO_LDFLAGS="-isysroot $sdk -target $3-apple-ios17.0$4" \
    go build -buildmode=c-archive -trimpath -ldflags "$flags" -o build/ios/$1-$2/libep.a ./cmd/mobile
}
one iphoneos arm64 arm64 ""; one iphonesimulator arm64 arm64 -simulator; one iphonesimulator amd64 x86_64 -simulator
mkdir -p apple/lib/iphoneos apple/lib/iphonesimulator
cp build/ios/iphoneos-arm64/libep.* apple/lib/iphoneos/; cp build/ios/iphonesimulator-arm64/libep.h apple/lib/iphonesimulator/
lipo -create build/ios/iphonesimulator-arm64/libep.a build/ios/iphonesimulator-amd64/libep.a -output apple/lib/iphonesimulator/libep.a
