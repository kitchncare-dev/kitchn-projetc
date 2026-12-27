import Foundation
import Observation

/// Écran de connexion.
@MainActor
@Observable
public final class SignInForm {
  public var email = ""
  public var password = ""
  public private(set) var isSending = false
  public private(set) var error: String?

  private let session: AppSession

  public init(session: AppSession) {
    self.session = session
  }

  public func submit() async {
    guard !isSending else { return }
    let address = email.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !address.isEmpty, !password.isEmpty else {
      error = "Saisissez votre adresse e-mail et votre mot de passe."
      return
    }
    error = nil
    isSending = true
    defer { isSending = false }
    do throws(APIError) {
      try await session.signIn(email: address, password: password)
      password = ""
    } catch {
      self.error = Self.message(for: error)
    }
  }

  /// Mêmes messages que sur le site (apps/web, page de connexion).
  private static func message(for error: APIError) -> String {
    switch error {
    case .refused(_, "account_suspended", _):
      "Ce compte est suspendu : la connexion n'est pas possible pour le moment."
    case .refused(401, _, _), .refused(422, _, _):
      "Adresse e-mail ou mot de passe incorrect."
    default: error.message
    }
  }
}
