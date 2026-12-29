import XCTest

/// Parcours dans le simulateur, avec des réponses simulées (`Kitchn/FakeAPI.swift`). Chaque écran laisse une capture,
/// publiée dans la PR ; elles s'y rangent par nom.
extension XCTestCase {
  @MainActor
  func launch(
    _ scenario: String, dark: Bool = false, largeText: Bool = false
  ) -> XCUIApplication {
    let app = XCUIApplication()
    app.launchEnvironment["KITCHN_FAKE_API"] = scenario
    if dark { app.launchEnvironment["KITCHN_DARK"] = "1" }
    app.launchArguments = ["-AppleLanguages", "(fr)", "-AppleLocale", "fr_FR"]
    if largeText {
      app.launchArguments += [
        "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityL",
      ]
    }
    app.launch()
    return app
  }

  /// Attend un élément et le fait défiler jusqu'à l'écran.
  @MainActor
  func reveal(
    _ element: XCUIElement, in app: XCUIApplication, file: StaticString = #filePath,
    line: UInt = #line
  ) {
    _ = element.waitForExistence(timeout: 5)
    for _ in 0..<10 where !element.exists || !element.isHittable { app.swipeUp() }
    // Un échec dit ce que l'écran montrait
    XCTAssertTrue(
      element.waitForExistence(timeout: 5),
      app.staticTexts.allElementsBoundByIndex.map(\.label).joined(separator: " | "),
      file: file, line: line)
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
