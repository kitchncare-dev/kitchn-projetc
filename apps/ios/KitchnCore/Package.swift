// swift-tools-version: 6.2
import PackageDescription

let package = Package(
  name: "KitchnCore",
  platforms: [.iOS(.v18), .macOS(.v15)],
  products: [
    .library(name: "KitchnCore", targets: ["KitchnCore"])
  ],
  targets: [
    .target(name: "KitchnCore"),
    .testTarget(name: "KitchnCoreTests", dependencies: ["KitchnCore"]),
  ],
  swiftLanguageModes: [.v6]
)
