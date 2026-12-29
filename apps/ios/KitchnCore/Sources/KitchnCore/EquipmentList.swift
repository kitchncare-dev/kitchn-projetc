import Foundation
import Observation

/// Équipements d'un établissement, les plus souvent en demande d'abord.
@MainActor
@Observable
public final class EquipmentList {
  public enum State: Equatable, Sendable {
    case loading
    case loaded
    /// Aucun établissement accessible à la personne
    case noEstablishment
    case failed(message: String)
  }

  public private(set) var state = State.loading
  public private(set) var establishments: [Establishment] = []
  public private(set) var establishmentID: String?
  public private(set) var equipment: [Equipment] = []
  /// Relecture impossible : ce qui a déjà été lu reste affiché
  public private(set) var warning: String?
  public var search = ""

  private let session: AppSession
  private let organizationID: String

  public init(session: AppSession, organizationID: String) {
    self.session = session
    self.organizationID = organizationID
  }

  public var found: [Equipment] { equipment.matching(search) }

  public func refresh() async {
    if case .failed = state { state = .loading }
    let chosen = establishmentID
    do throws(APIError) {
      let establishments = try await session.api.establishments(organizationID: organizationID)
      guard
        let establishment = establishments.first(where: { $0.id == chosen }) ?? establishments.first
      else {
        state = .noEstablishment
        return
      }
      let items = try await session.api.equipment(
        organizationID: organizationID, establishmentID: establishment.id)
      // Un autre établissement a pu être choisi pendant la lecture
      guard establishmentID == chosen else { return }
      self.establishments = establishments
      establishmentID = establishment.id
      equipment = items
      warning = nil
      state = .loaded
    } catch {
      guard !Task.isCancelled else { return }
      if error == .sessionEnded { return session.end() }
      if state == .loaded {
        warning = error.message
      } else {
        state = .failed(message: error.message)
      }
    }
  }

  public func choose(establishment id: String) async {
    guard id != establishmentID else { return }
    establishmentID = id
    equipment = []
    state = .loading
    await refresh()
  }
}

extension [Equipment] {
  /// Tous les mots, dans le nom, la marque, le modèle ou l'emplacement ; sans tenir compte des accents.
  public func matching(_ search: String) -> [Equipment] {
    let words = search.split(separator: " ")
    return filter { equipment in
      let text = "\(equipment.name) \(equipment.detail ?? "")"
      return words.allSatisfy { text.localizedStandardContains($0) }
    }
  }
}
