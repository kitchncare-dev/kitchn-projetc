import Foundation
import Observation

/// Technicien d'une équipe, vu par la personne qui la gère (`TeamTechnicianDto`).
public struct TeamMember: Decodable, Equatable, Identifiable, Sendable {
  public let id: String
  public let firstName: String
  let lastName: String
  public let email: String
  let role: String
  let verificationStatus: String
  let isProvisional: Bool
  let isOnline: Bool
  let activeMissions: Int
  let allowedActions: [String]

  public var name: String { "\(firstName) \(lastName)" }
  public var isOwner: Bool { role == "OWNER" }
  public var canRenewPassword: Bool { allowedActions.contains("reset_password") }
  public var canRemove: Bool { allowedActions.contains("remove") }

  /// « En ligne · 2 missions en cours »
  public var status: String {
    let file: String? =
      switch verificationStatus {
      case "ACCEPTED": nil
      case "SUSPENDED": "Suspendu"
      case "REFUSED": "Refusé"
      default: "Dossier en cours"
      }
    let missions =
      activeMissions > 0
      ? "\(activeMissions) mission\(activeMissions > 1 ? "s" : "") en cours" : nil
    let presence =
      isProvisional ? "Première connexion à faire" : isOnline ? "En ligne" : "Hors ligne"
    return [file, presence, missions].compactMap(\.self).joined(separator: " · ")
  }

  enum CodingKeys: String, CodingKey {
    case email, role
    case id = "technician_profile_id"
    case firstName = "first_name"
    case lastName = "last_name"
    case verificationStatus = "verification_status"
    case isProvisional = "provisional_account"
    case isOnline = "online"
    case activeMissions = "active_missions"
    case allowedActions = "allowed_actions"
  }
}

/// `CreateTeamTechnicianDto`
struct TeamMemberInput: Encodable, Sendable {
  let firstName: String
  let lastName: String
  let email: String
  let phone: String?

  enum CodingKeys: String, CodingKey {
    case email, phone
    case firstName = "first_name"
    case lastName = "last_name"
  }
}

/// Identifiants à transmettre. L'API ne montre ce mot de passe qu'une fois ; il n'est gardé qu'en mémoire.
public struct Credentials: Decodable, Equatable, Identifiable, Sendable {
  public let member: TeamMember
  public let password: String
  public var id: String { member.id }

  enum CodingKeys: String, CodingKey {
    case member = "technician"
    case password = "temporary_password"
  }
}

/// Équipe : qui en fait partie, et les comptes que la personne crée ou retire.
@MainActor
@Observable
public final class TeamScreen {
  public enum State: Equatable, Sendable {
    case loading
    case loaded([TeamMember])
    case failed(message: String)
  }

  public private(set) var state = State.loading
  /// À transmettre ; effacés quand la personne ferme leur feuille
  public var credentials: Credentials?
  public private(set) var isChanging = false
  public private(set) var error: String?
  private let organizationID: String
  private let session: AppSession

  public init(session: AppSession, organizationID: String) {
    self.session = session
    self.organizationID = organizationID
  }

  public func refresh() async {
    if case .failed = state { state = .loading }
    do throws(APIError) {
      state = .loaded(try await session.api.team(organizationID))
      error = nil
    } catch {
      guard !Task.isCancelled else { return }
      if error == .sessionEnded { return session.end() }
      if case .loaded = state {
        self.error = error.message
      } else {
        state = .failed(message: error.message)
      }
    }
  }

  /// Rend `true` si le compte est créé ; ses identifiants sont alors dans `credentials`.
  public func add(firstName: String, lastName: String, email: String, phone: String) async -> Bool {
    func trimmed(_ text: String) -> String { text.trimmingCharacters(in: .whitespacesAndNewlines) }
    let member = TeamMemberInput(
      firstName: trimmed(firstName), lastName: trimmed(lastName), email: trimmed(email),
      phone: trimmed(phone).isEmpty ? nil : trimmed(phone))
    guard !member.firstName.isEmpty, !member.lastName.isEmpty, member.email.contains("@") else {
      error = "Indiquez le prénom, le nom et l'adresse e-mail."
      return false
    }
    return await change { api, organizationID throws(APIError) in
      self.credentials = try await api.add(member: member, to: organizationID)
    }
  }

  public func renewPassword(_ member: TeamMember) async {
    _ = await change { api, organizationID throws(APIError) in
      self.credentials = try await api.renewPassword(
        memberID: member.id, organizationID: organizationID)
    }
  }

  public func remove(_ member: TeamMember) async {
    _ = await change { api, organizationID throws(APIError) in
      try await api.remove(memberID: member.id, organizationID: organizationID)
    }
  }

  /// Une erreur d'un essai précédent ne doit pas s'afficher dans un formulaire rouvert.
  public func clearError() { error = nil }

  private func change(
    _ action: @MainActor (APIClient, String) async throws(APIError) -> Void
  ) async -> Bool {
    guard !isChanging else { return false }
    isChanging = true
    error = nil
    defer { isChanging = false }
    do throws(APIError) {
      try await action(session.api, organizationID)
    } catch {
      if error == .sessionEnded { session.end() } else { self.error = error.message }
      return false
    }
    await refresh()
    return true
  }
}
