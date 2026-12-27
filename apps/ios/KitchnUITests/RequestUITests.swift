import XCTest

/// Espace restaurateur : demandes et suivi.
final class RequestUITests: XCTestCase {
  override func setUpWithError() throws {
    continueAfterFailure = false
  }

  @MainActor
  func testListThenTracking() throws {
    let app = launch("signedIn")
    let request = row(app, "Armoire froide positive")
    XCTAssertTrue(request.waitForExistence(timeout: 30))
    capture(app, name: "10-demandes")

    request.tap()
    XCTAssertTrue(app.staticTexts["Technicien en route"].firstMatch.waitForExistence(timeout: 10))
    XCTAssertTrue(app.staticTexts["4 8 2 1"].exists)
    capture(app, name: "11-suivi")

    app.navigationBars.buttons.firstMatch.tap()
    let closed = app.buttons["Clôturées"]
    XCTAssertTrue(closed.waitForExistence(timeout: 10))
    closed.tap()
    let done = row(app, "Machine à glaçons")
    XCTAssertTrue(done.waitForExistence(timeout: 10))
    capture(app, name: "12-demandes-cloturees")
  }

  @MainActor
  func testNoRequestYet() throws {
    let app = launch("newCustomer")
    XCTAssertTrue(app.staticTexts["Aucune demande en cours"].waitForExistence(timeout: 30))
    capture(app, name: "13-aucune-demande")
  }

  /// Thème sombre et très grand texte : la liste et le suivi restent lisibles.
  @MainActor
  func testDarkThemeAndLargeText() throws {
    let app = launch("signedIn", dark: true, largeText: true)
    let request = row(app, "Armoire froide positive")
    XCTAssertTrue(request.waitForExistence(timeout: 30))
    capture(app, name: "14-demandes-sombre-grand-texte")
    request.tap()
    XCTAssertTrue(app.staticTexts["Technicien en route"].firstMatch.waitForExistence(timeout: 10))
    capture(app, name: "15-suivi-sombre-grand-texte")
  }

  /// VoiceOver lit une ligne d'un bloc : on la retrouve par une partie de son libellé.
  @MainActor
  private func row(_ app: XCUIApplication, _ name: String) -> XCUIElement {
    app.buttons.matching(NSPredicate(format: "label CONTAINS %@", name)).firstMatch
  }
}
