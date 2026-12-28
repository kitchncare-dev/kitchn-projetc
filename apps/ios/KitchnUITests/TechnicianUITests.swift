import XCTest

/// Espace technicien : de la proposition au devis envoyé.
final class TechnicianUITests: XCTestCase {
  override func setUpWithError() throws {
    continueAfterFailure = false
  }

  @MainActor
  func testAcceptThenQuote() throws {
    let app = launch("technician")
    let offer = app.buttons.matching(
      NSPredicate(format: "label CONTAINS 'Armoire froide positive'")
    ).firstMatch
    XCTAssertTrue(offer.waitForExistence(timeout: 30))
    XCTAssertTrue(app.switches.firstMatch.waitForExistence(timeout: 10))
    capture(app, name: "28-propositions")

    offer.tap()
    let accept = app.buttons["Accepter la demande"]
    XCTAssertTrue(accept.waitForExistence(timeout: 10))
    capture(app, name: "29-proposition")
    accept.tap()

    let start = app.buttons["Je pars"]
    XCTAssertTrue(start.waitForExistence(timeout: 10))
    capture(app, name: "30-mission")
    start.tap()
    XCTAssertTrue(app.staticTexts["En route depuis 10:30"].waitForExistence(timeout: 10))

    let code = app.textFields["Code du client"]
    for _ in 0..<4 where !code.exists || !code.isHittable { app.swipeUp() }
    code.tap()
    code.typeText("4821")
    capture(app, name: "31-mission-code")
    let confirm = app.buttons["Valider mon arrivée"]
    for _ in 0..<4 where !confirm.isHittable { app.swipeUp() }
    confirm.tap()
    let confirmed = app.staticTexts["Arrivée confirmée par le code du client : il est prévenu."]
    _ = confirmed.waitForExistence(timeout: 3)
    for _ in 0..<4 where !confirmed.exists { app.swipeDown() }
    XCTAssertTrue(confirmed.waitForExistence(timeout: 10))

    tap(app.buttons["Faire mon rapport"], in: app)
    let found = app.descendants(matching: .any)["Oui, cause identifiée"].firstMatch
    XCTAssertTrue(found.waitForExistence(timeout: 10))
    found.tap()
    let findings = app.descendants(matching: .any)["Constat"].firstMatch
    findings.tap()
    findings.typeText("Résistance de sole hors service.")
    capture(app, name: "32-rapport")
    tap(app.buttons["Envoyer le rapport"], in: app)

    tap(app.buttons["Faire le devis"], in: app)
    let price = app.textFields["Prix unitaire hors taxes, en euros"]
    XCTAssertTrue(price.waitForExistence(timeout: 10))
    price.tap()
    price.typeText("60")
    app.buttons["OK"].tap()
    capture(app, name: "33-devis-saisie")
    tap(app.buttons["Envoyer le devis"], in: app)

    let sent = app.buttons.matching(
      NSPredicate(format: "label CONTAINS 'en attente du choix du client'")
    ).firstMatch
    XCTAssertTrue(sent.waitForExistence(timeout: 10))
    capture(app, name: "34-mission-devis")
  }

  /// Attend un bouton, le fait défiler jusqu'à l'écran, puis l'actionne.
  @MainActor
  private func tap(_ button: XCUIElement, in app: XCUIApplication) {
    _ = button.waitForExistence(timeout: 10)
    for _ in 0..<6 where !button.exists || !button.isHittable { app.swipeUp() }
    button.tap()
  }
}
