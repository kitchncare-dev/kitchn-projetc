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
    tap(code, in: app)
    code.typeText("4821")
    capture(app, name: "31-mission-code")
    tap(app.buttons["Valider mon arrivée"], in: app)
    let confirmed = app.staticTexts["Arrivée confirmée par le code du client : il est prévenu."]
    _ = confirmed.waitForExistence(timeout: 3)
    for _ in 0..<4 where !confirmed.exists { app.swipeDown() }
    XCTAssertTrue(confirmed.waitForExistence(timeout: 10))

    tap(app.buttons["Faire mon rapport"], in: app)
    let found = app.descendants(matching: .any)["Oui, cause identifiée"].firstMatch
    XCTAssertTrue(found.waitForExistence(timeout: 10))
    found.tap()
    let findings = app.descendants(matching: .any)["findings"].firstMatch
    findings.tap()
    findings.typeText("Résistance de sole hors service.")
    app.buttons["OK"].tap()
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

  @MainActor
  func testRepairThenHistory() throws {
    let app = launch("technicianRepair")
    let missions = app.tabBars.buttons["Missions"]
    XCTAssertTrue(missions.waitForExistence(timeout: 30))
    missions.tap()
    let mission = app.buttons.matching(
      NSPredicate(format: "label CONTAINS 'Armoire froide positive'")
    ).firstMatch
    XCTAssertTrue(mission.waitForExistence(timeout: 10))
    mission.tap()
    tap(app.buttons["Démarrer l'intervention"], in: app)
    reveal(app.buttons["Compte rendu et fin"], in: app)
    capture(app, name: "35-intervention")

    tap(app.buttons["Compte rendu et fin"], in: app)
    let work = app.descendants(matching: .any)["workDone"].firstMatch
    XCTAssertTrue(work.waitForExistence(timeout: 10))
    work.tap()
    work.typeText("Résistance de sole remplacée.")
    app.buttons["OK"].tap()
    tap(app.buttons["Oui, remis en service"], in: app)
    capture(app, name: "36-compte-rendu")
    tap(app.buttons["Terminer l'intervention"], in: app)
    let confirm = app.alerts.buttons["Terminer"]
    XCTAssertTrue(confirm.waitForExistence(timeout: 10))
    confirm.tap()
    XCTAssertTrue(app.staticTexts["Mission close"].waitForExistence(timeout: 10))

    app.navigationBars.buttons.firstMatch.tap()
    let past = app.buttons["Terminées"]
    XCTAssertTrue(past.waitForExistence(timeout: 10))
    past.tap()
    let closed = app.buttons.matching(
      NSPredicate(format: "label CONTAINS 'Machine à glaçons'")
    ).firstMatch
    XCTAssertTrue(closed.waitForExistence(timeout: 10))
    closed.tap()
    reveal(app.staticTexts["Avis du client"], in: app)
    capture(app, name: "37-mission-terminee")
  }

  @MainActor
  func testFinancesAndProfile() throws {
    let app = launch("technician")
    let finances = app.tabBars.buttons["Finances"]
    XCTAssertTrue(finances.waitForExistence(timeout: 30))
    finances.tap()
    XCTAssertTrue(app.staticTexts["Décembre 2026"].waitForExistence(timeout: 10))
    let labor = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", "Main-d'œuvre"))
      .firstMatch
    reveal(labor, in: app)
    capture(app, name: "38-finances")

    app.tabBars.buttons["Propositions"].tap()
    let back = app.navigationBars.buttons.firstMatch
    tap(app.buttons["Répartir dans l'équipe"], in: app)
    let teammate = app.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Camille Durand'"))
      .firstMatch
    reveal(teammate, in: app)
    capture(app, name: "48-repartition")
    teammate.tap()
    XCTAssertTrue(app.alerts.buttons["Confier"].waitForExistence(timeout: 10))
    app.alerts.buttons["Retour"].tap()

    app.tabBars.buttons["Compte"].tap()
    tap(app.buttons["Horaires et absences"], in: app)
    let monday = app.switches["Lundi"]
    XCTAssertTrue(monday.waitForExistence(timeout: 10))
    capture(app, name: "39-horaires")
    tap(app.buttons["Ajouter une absence"], in: app)
    XCTAssertTrue(app.buttons["Ajouter l'absence"].waitForExistence(timeout: 10))
    app.buttons["Fermer"].tap()
    back.tap()

    tap(app.buttons["Zone d'intervention"], in: app)
    XCTAssertTrue(app.textFields["Ville"].waitForExistence(timeout: 10))
    capture(app, name: "40-zone")
    back.tap()
    tap(app.buttons["Compétences"], in: app)
    reveal(app.buttons["Four mixte"], in: app)
    capture(app, name: "41-competences")
    back.tap()
    tap(app.buttons["Mon équipe"], in: app)
    reveal(app.buttons["Retirer de l'équipe"], in: app)
    capture(app, name: "42-equipe")
    back.tap()
    tap(app.buttons["Avis reçus"], in: app)
    reveal(app.staticTexts["Rapide et clair."], in: app)
    capture(app, name: "49-avis-recus")
    back.tap()
    tap(app.buttons["Mon dossier"], in: app)
    let add = app.buttons["Déposer une nouvelle version"]
    reveal(add, in: app)
    capture(app, name: "50-dossier")
    tap(add, in: app)
    XCTAssertTrue(app.buttons["Choisir un PDF"].waitForExistence(timeout: 10))
    capture(app, name: "51-justificatif")
  }
}
