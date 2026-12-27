import Observation

/// Premier mot de passe d'un technicien ajouté par sa société (R14) : l'API refuse le reste tant qu'il n'est pas choisi.
@MainActor
@Observable
public final class FirstPasswordForm {
  public var current = ""
  public var new = ""
  public var confirmation = ""
  public private(set) var isSending = false
  public private(set) var error: String?

  private let session: AppSession

  public init(session: AppSession) {
    self.session = session
  }

  public func submit() async {
    guard !isSending else { return }
    guard !current.isEmpty, !new.isEmpty else {
      error = "Saisissez le mot de passe provisoire, puis le nouveau."
      return
    }
    guard new == confirmation else {
      error = "Les deux mots de passe ne correspondent pas."
      return
    }
    error = nil
    isSending = true
    defer { isSending = false }
    do throws(APIError) {
      try await session.choosePassword(current: current, new: new)
      current = ""
      new = ""
      confirmation = ""
    } catch .refused(_, "validation_error", _) {
      // La règle est celle de l'API (apps/api, credentials.ts), rappelée sous le champ
      error = "Ce mot de passe ne convient pas : vérifiez la longueur et les caractères demandés."
    } catch .sessionEnded {
      session.end()
    } catch {
      self.error = error.message
    }
  }
}
