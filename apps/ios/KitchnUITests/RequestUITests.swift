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

    row(app, "Messages").tap()
    // Un champ sur plusieurs lignes n'est pas toujours vu comme un `textField`
    let field = app.descendants(matching: .any)["message"].firstMatch
    XCTAssertTrue(field.waitForExistence(timeout: 10))
    XCTAssertTrue(app.staticTexts["Nouveau"].waitForExistence(timeout: 10))
    capture(app, name: "27-messages")
    field.tap()
    field.typeText("Parfait, je vous attends.")
    app.buttons["Envoyer"].tap()
    XCTAssertTrue(app.staticTexts["Parfait, je vous attends."].waitForExistence(timeout: 10))
    app.navigationBars.buttons.firstMatch.tap()
    XCTAssertTrue(app.navigationBars["Suivi"].waitForExistence(timeout: 10))

    app.navigationBars.buttons.firstMatch.tap()
    let closed = app.buttons["Clôturées"]
    XCTAssertTrue(closed.waitForExistence(timeout: 10))
    closed.tap()
    let done = row(app, "Machine à glaçons")
    XCTAssertTrue(done.waitForExistence(timeout: 10))
    capture(app, name: "12-demandes-cloturees")

    done.tap()
    let review = app.buttons["Donner mon avis"]
    XCTAssertTrue(review.waitForExistence(timeout: 10))
    capture(app, name: "25-intervention-terminee")
    review.tap()
    let star = app.buttons["Ponctualité : 5 sur 5"]
    XCTAssertTrue(star.waitForExistence(timeout: 10))
    star.tap()
    app.buttons["Efficacité et compétence : 4 sur 5"].tap()
    XCTAssertTrue(star.isSelected)
    capture(app, name: "26-avis")
  }

  @MainActor
  func testNoRequestYet() throws {
    let app = launch("newCustomer")
    XCTAssertTrue(app.staticTexts["Aucune demande en cours"].waitForExistence(timeout: 30))
    capture(app, name: "13-aucune-demande")
  }

  @MainActor
  func testNewRequest() throws {
    let app = launch("signedIn")
    let create = app.buttons["Nouvelle demande"]
    XCTAssertTrue(create.waitForExistence(timeout: 30))
    create.tap()
    let choose = app.buttons["Choisir l'équipement"]
    XCTAssertTrue(choose.waitForExistence(timeout: 10))
    choose.tap()
    // La liste des demandes, derrière la feuille, a aussi une ligne « Four mixte »
    let oven = app.buttons.matching(
      NSPredicate(format: "label CONTAINS 'Four mixte' AND label CONTAINS 'Cuisine'")
    ).firstMatch
    XCTAssertTrue(oven.waitForExistence(timeout: 10))
    oven.tap()

    let symptom = app.buttons["Ne chauffe plus"]
    XCTAssertTrue(symptom.waitForExistence(timeout: 10))
    symptom.tap()
    capture(app, name: "16-nouvelle-demande")

    let send = app.buttons["Envoyer la demande"]
    for _ in 0..<4 where !send.exists || !send.isHittable { app.swipeUp() }
    send.tap()
    let confirm = app.alerts.buttons["Envoyer maintenant"]
    XCTAssertTrue(confirm.waitForExistence(timeout: 10))
    capture(app, name: "17-nouvelle-demande-confirmation")
    confirm.tap()
    XCTAssertTrue(app.navigationBars["Suivi"].waitForExistence(timeout: 10))
    XCTAssertTrue(app.buttons["Annuler la demande"].waitForExistence(timeout: 10))
  }

  @MainActor
  func testNoTechnicianThenRelaunch() throws {
    let app = launch("signedIn")
    let request = row(app, "Lave-vaisselle à capot")
    XCTAssertTrue(request.waitForExistence(timeout: 30))
    request.tap()
    let relaunch = row(app, "Relancer la recherche")
    XCTAssertTrue(relaunch.waitForExistence(timeout: 10))
    capture(app, name: "18-sans-technicien")
    let delete = app.buttons["Supprimer la demande"]
    for _ in 0..<4 where !delete.exists || !delete.isHittable { app.swipeUp() }
    delete.tap()
    XCTAssertTrue(app.alerts.buttons["Garder"].waitForExistence(timeout: 10))
    app.alerts.buttons["Garder"].tap()
  }

  @MainActor
  func testQuoteToDecide() throws {
    let app = launch("quoteReceived")
    openQuote(app, button: "Lire le devis et répondre", capture: "19-devis-recu")
    capture(app, name: "20-devis")
    let accept = app.buttons["Réparer maintenant"]
    scroll(app, to: accept)
    capture(app, name: "21-devis-choix")
    accept.tap()
    let confirm = app.alerts.buttons["Confirmer"]
    XCTAssertTrue(confirm.waitForExistence(timeout: 10))
    capture(app, name: "22-devis-confirmation")
    app.alerts.buttons["Retour"].tap()
  }

  @MainActor
  func testQuoteToSchedule() throws {
    let app = launch("quoteToSchedule")
    openQuote(app, button: "Lire le devis et répondre")
    let propose = app.buttons["Proposer un créneau"]
    scroll(app, to: propose)
    capture(app, name: "23-devis-creneaux")
    propose.tap()
    XCTAssertTrue(app.buttons["Envoyer au technicien"].waitForExistence(timeout: 10))
    capture(app, name: "24-proposer-un-creneau")
  }

  @MainActor
  private func openQuote(_ app: XCUIApplication, button: String, capture name: String? = nil) {
    let request = row(app, "Four mixte")
    XCTAssertTrue(request.waitForExistence(timeout: 30))
    request.tap()
    let open = app.buttons[button]
    XCTAssertTrue(open.waitForExistence(timeout: 10))
    if let name { capture(app, name: name) }
    scroll(app, to: open)
    open.tap()
    XCTAssertTrue(app.navigationBars["Devis"].waitForExistence(timeout: 10))
  }

  @MainActor
  private func scroll(_ app: XCUIApplication, to element: XCUIElement) {
    for _ in 0..<4 where !element.exists || !element.isHittable { app.swipeUp() }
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
