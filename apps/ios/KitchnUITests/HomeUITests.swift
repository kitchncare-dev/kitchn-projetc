import XCTest

/// Parcours dans le simulateur, avec des réponses simulées. Chaque écran laisse une capture.
final class HomeUITests: XCTestCase {
  override func setUpWithError() throws {
    continueAfterFailure = false
  }

  @MainActor
  func testServiceAvailable() throws {
    let app = launch(scenario: "available")
    XCTAssertTrue(app.staticTexts["Service disponible"].waitForExistence(timeout: 30))
    capture(app, name: "accueil-disponible")
  }

  @MainActor
  func testOfflineOffersToRetry() throws {
    let app = launch(scenario: "offline")
    XCTAssertTrue(app.staticTexts["Service injoignable"].waitForExistence(timeout: 30))
    XCTAssertTrue(app.buttons["Réessayer"].isHittable)
    capture(app, name: "accueil-hors-ligne")
  }

  @MainActor
  private func launch(scenario: String) -> XCUIApplication {
    let app = XCUIApplication()
    app.launchEnvironment["KITCHN_FAKE_API"] = scenario
    app.launch()
    return app
  }

  @MainActor
  private func capture(_ app: XCUIApplication, name: String) {
    let attachment = XCTAttachment(screenshot: app.screenshot())
    attachment.name = name
    attachment.lifetime = .keepAlways
    add(attachment)
  }
}
