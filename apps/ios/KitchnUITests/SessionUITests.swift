import XCTest

/// Parcours dans le simulateur, avec des réponses simulées (`Kitchn/FakeAPI.swift`). Chaque écran laisse une capture,
/// publiée dans la PR ; elles s'y rangent par nom.
final class SessionUITests: XCTestCase {
  override func setUpWithError() throws {
    continueAfterFailure = false
  }

  @MainActor
  func testSignInThenSignOut() throws {
    let app = launch("signedOut")
    let email = app.textFields["Adresse e-mail"]
    XCTAssertTrue(email.waitForExistence(timeout: 30))
    capture(app, name: "1-connexion")

    signIn(app)
    XCTAssertTrue(app.staticTexts["Compte"].waitForExistence(timeout: 10))
    capture(app, name: "3-compte")

    app.buttons["Se déconnecter"].firstMatch.tap()
    XCTAssertTrue(app.staticTexts["Se déconnecter de cet iPhone ?"].waitForExistence(timeout: 10))
    app.buttons.matching(identifier: "Se déconnecter").allElementsBoundByIndex.last?.tap()
    XCTAssertTrue(email.waitForExistence(timeout: 10))
  }

  @MainActor
  func testRefusedSignIn() throws {
    let app = launch("refused")
    signIn(app)
    let error = app.staticTexts["Adresse e-mail ou mot de passe incorrect."]
    XCTAssertTrue(error.waitForExistence(timeout: 10))
    capture(app, name: "2-connexion-refusee")
  }

  @MainActor
  func testForgottenPassword() throws {
    let app = launch("signedOut")
    let link = app.buttons["Mot de passe oublié"]
    XCTAssertTrue(link.waitForExistence(timeout: 30))
    link.tap()
    XCTAssertTrue(app.buttons["Recevoir un lien"].waitForExistence(timeout: 10))
    let email = app.textFields["Adresse e-mail"].firstMatch
    email.tap()
    email.typeText("camille@example.com\n")
    XCTAssertTrue(app.staticTexts["Consultez votre messagerie"].waitForExistence(timeout: 10))
    capture(app, name: "4-mot-de-passe-oublie")
  }

  @MainActor
  func testProvisionalPassword() throws {
    let app = launch("provisional")
    XCTAssertTrue(app.buttons["Enregistrer"].waitForExistence(timeout: 30))
    capture(app, name: "5-premier-mot-de-passe")
  }

  @MainActor
  func testOfflineOffersToRetry() throws {
    let app = launch("offline")
    let retry = app.buttons["Réessayer"]
    XCTAssertTrue(retry.waitForExistence(timeout: 30))
    XCTAssertTrue(retry.isHittable)
    capture(app, name: "6-hors-ligne")
  }

  /// Thème sombre et très grand texte : rien ne doit être coupé ni disparaître.
  @MainActor
  func testDarkThemeAndLargeText() throws {
    let account = launch("signedIn", dark: true)
    XCTAssertTrue(account.staticTexts["Compte"].waitForExistence(timeout: 30))
    capture(account, name: "7-compte-sombre")

    let signIn = launch("signedOut", dark: true, largeText: true)
    XCTAssertTrue(signIn.textFields["Adresse e-mail"].waitForExistence(timeout: 30))
    capture(signIn, name: "8-connexion-sombre-grand-texte")
  }

  @MainActor
  private func launch(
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

  @MainActor
  private func signIn(_ app: XCUIApplication) {
    let email = app.textFields["Adresse e-mail"]
    XCTAssertTrue(email.waitForExistence(timeout: 30))
    email.tap()
    email.typeText("camille@example.com")
    let password = app.secureTextFields["Mot de passe"]
    password.tap()
    password.typeText("Essai-1234\n")
  }

  @MainActor
  private func capture(_ app: XCUIApplication, name: String) {
    let attachment = XCTAttachment(screenshot: app.screenshot())
    attachment.name = name
    attachment.lifetime = .keepAlways
    add(attachment)
  }
}
