import XCTest

/// Espace technicien : de la proposition à l'arrivée chez le client.
final class TechnicianUITests: XCTestCase {
  override func setUpWithError() throws {
    continueAfterFailure = false
  }

  @MainActor
  func testAcceptThenArrive() throws {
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
  }
}
