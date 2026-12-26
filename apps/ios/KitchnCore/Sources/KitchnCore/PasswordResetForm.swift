import Foundation
import Observation

/// Demande d'un lien pour choisir un nouveau mot de passe. Le lien reçu par e-mail s'ouvre sur le site.
@MainActor
@Observable
public final class PasswordResetForm {
  public var email: String
  public private(set) var isSending = false
  public private(set) var isSent = false
  public private(set) var error: String?

  private let api: APIClient

  public init(session: AppSession, email: String) {
    api = session.api
    self.email = email
  }

  public func submit() async {
    guard !isSending else { return }
    email = email.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !email.isEmpty else {
      error = "Saisissez l'adresse e-mail de votre compte."
      return
    }
    error = nil
    isSending = true
    defer { isSending = false }
    do throws(APIError) {
      try await api.requestPasswordReset(email: email)
      isSent = true
    } catch .refused(422, _, _) {
      error = "Vérifiez l'adresse e-mail : elle semble incomplète."
    } catch {
      self.error = error.message
    }
  }
}
