import XCTest

/// Équipements du restaurateur, et documents légaux à accepter avant d'entrer.
final class EquipmentUITests: XCTestCase {
  override func setUpWithError() throws {
    continueAfterFailure = false
  }

  @MainActor
  func testRecordThenNewEquipment() throws {
    let app = launch("signedIn")
    let tab = app.tabBars.buttons["Équipements"]
    XCTAssertTrue(tab.waitForExistence(timeout: 30))
    tab.tap()
    let fridge = app.buttons.matching(
      NSPredicate(format: "label CONTAINS 'Armoire froide positive'")
    ).firstMatch
    XCTAssertTrue(fridge.waitForExistence(timeout: 10))
    capture(app, name: "43-equipements")
    fridge.tap()
    XCTAssertTrue(app.buttons["Demander une intervention"].waitForExistence(timeout: 10))
    capture(app, name: "44-fiche-equipement")
    declareHistoryEntry(app)
    app.navigationBars.buttons.firstMatch.tap()
    XCTAssertTrue(app.navigationBars["Équipement"].waitForExistence(timeout: 10))
    app.navigationBars.buttons.firstMatch.tap()

    let add = app.buttons["Ajouter un équipement"]
    XCTAssertTrue(add.waitForExistence(timeout: 10))
    add.tap()
    let choose = app.buttons["Choisir le type"]
    XCTAssertTrue(choose.waitForExistence(timeout: 10))
    choose.tap()
    let oven = app.buttons["Four mixte"]
    XCTAssertTrue(oven.waitForExistence(timeout: 10))
    oven.tap()
    let levels = app.textFields["Niveaux"]
    XCTAssertTrue(levels.waitForExistence(timeout: 10))
    levels.tap()
    levels.typeText("10\n")
    capture(app, name: "45-nouvel-equipement")
    let send = app.buttons["Ajouter l'équipement"]
    for _ in 0..<6 where !send.exists || !send.isHittable { app.swipeUp() }
    send.tap()
    XCTAssertTrue(app.staticTexts["Équipement ajouté"].waitForExistence(timeout: 10))
  }

  /// Depuis la fiche, ouvre l'historique et y ajoute une ligne ; l'historique reste à l'écran.
  @MainActor
  private func declareHistoryEntry(_ app: XCUIApplication) {
    let history = app.buttons["Historique"]
    for _ in 0..<6 where !history.exists || !history.isHittable { app.swipeUp() }
    history.tap()
    let add = app.buttons["Ajouter une ligne"]
    XCTAssertTrue(add.waitForExistence(timeout: 10))
    XCTAssertTrue(app.navigationBars["Historique"].waitForExistence(timeout: 10))
    capture(app, name: "47-historique")
    add.tap()
    let description = app.descendants(matching: .any)["history-description"].firstMatch
    XCTAssertTrue(description.waitForExistence(timeout: 10))
    description.tap()
    description.typeText("Joint de porte usé")
    app.buttons["OK"].tap()
    let send = app.buttons["Ajouter à l'historique"]
    for _ in 0..<6 where !send.exists || !send.isHittable { app.swipeUp() }
    send.tap()
    XCTAssertTrue(send.waitForNonExistence(timeout: 10))
  }

  @MainActor
  func testTermsToAccept() throws {
    let app = launch("terms")
    let accept = app.buttons["Accepter"]
    XCTAssertTrue(accept.waitForExistence(timeout: 30))
    capture(app, name: "46-documents-legaux")
    accept.tap()
    XCTAssertTrue(app.tabBars.buttons["Demandes"].waitForExistence(timeout: 10))
  }
}
