import XCTest

/// Parcours dans le simulateur, avec des réponses simulées (`Kitchn/FakeAPI.swift`). Chaque écran laisse une capture,
/// publiée dans la PR ; elles s'y rangent par nom.
extension XCTestCase {
  @MainActor
  func launch(
    _ scenario: String, dark: Bool = false, largeText: Bool = false
  ) -> XCUIApplication {
    XCUIDevice.shared.appearance = dark ? .dark : .light
    let app = XCUIApplication()
    app.launchEnvironment["KITCHN_FAKE_API"] = scenario
    app.launchArguments = ["-AppleLanguages", "(fr)", "-AppleLocale", "fr_FR"]
    if largeText {
      app.launchArguments += [
        "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityL",
      ]
    }
    app.launch()
    return app
  }

  /// Attend un élément en faisant défiler l'écran : plus bas, il n'existe pas encore.
  @MainActor
  func reveal(
    _ element: XCUIElement, in app: XCUIApplication, file: StaticString = #filePath,
    line: UInt = #line
  ) {
    _ = element.waitForExistence(timeout: 5)
    for _ in 0..<10 where !element.exists || !element.isHittable { app.swipeUp() }
    XCTAssertTrue(element.waitForExistence(timeout: 5), file: file, line: line)
  }

  @MainActor
  func tap(
    _ element: XCUIElement, in app: XCUIApplication, file: StaticString = #filePath,
    line: UInt = #line
  ) {
    reveal(element, in: app, file: file, line: line)
    element.tap()
  }

  @MainActor
  func capture(_ app: XCUIApplication, name: String) {
    let attachment = XCTAttachment(screenshot: app.screenshot())
    attachment.name = name
    attachment.lifetime = .keepAlways
    add(attachment)
  }
}
