import Foundation
import Observation

/// Technicien à qui confier une demande ou une mission.
public struct Teammate: Equatable, Identifiable, Sendable {
  /// Sa proposition, ou son profil pour reprendre une mission
  public let id: String
  public let firstName: String
  let lastName: String
  /// L'API n'attribue rien à un technicien hors ligne
  public let isOnline: Bool
  /// « 4 km · 35,70 € »
  let terms: String?

  public var name: String { "\(firstName) \(lastName)" }
  public var detail: String? { isOnline ? terms : "Hors ligne" }
}

/// Demande proposée à l'équipe, avec les techniciens qui l'ont reçue (`TeamOfferDto`).
public struct TeamOffer: Decodable, Equatable, Identifiable, Sendable {
  private struct Recipient: Decodable {
    let offerID: String
    let firstName: String
    let lastName: String
    let isOnline: Bool
    let distance: Double?
    let feeCents: Int

    enum CodingKeys: String, CodingKey {
      case offerID = "offer_id"
      case firstName = "first_name"
      case lastName = "last_name"
      case isOnline = "online"
      case distance = "distance_km"
      case feeCents = "technician_fee_cents"
    }
  }

  public let offer: Offer
  public let recipients: [Teammate]
  /// Celui de la demande : la proposition montrée peut changer d'une lecture à l'autre
  public let id: String

  /// « Restaurant · Paris (75011) » : la distance dépend du technicien
  public var place: String { offer.place.area }

  public init(from decoder: any Decoder) throws {
    let values = try decoder.container(keyedBy: CodingKeys.self)
    let offer = try values.decode(Offer.self, forKey: .offer)
    self.offer = offer
    id = try values.nestedContainer(keyedBy: OfferKeys.self, forKey: .offer)
      .decode(String.self, forKey: .requestID)
    recipients = try values.decode([Recipient].self, forKey: .recipients).map { person in
      let distance = person.distance.map { "\(Int($0.rounded())) km" }
      let fee = money(person.feeCents, currency: offer.currency)
      return Teammate(
        id: person.offerID, firstName: person.firstName, lastName: person.lastName,
        isOnline: person.isOnline,
        terms: [distance, fee].compactMap(\.self).joined(separator: " · "))
    }
  }

  private enum CodingKeys: String, CodingKey { case offer, recipients }
  private enum OfferKeys: String, CodingKey { case requestID = "service_request_id" }
}

/// Mission en cours d'un technicien de l'équipe (`TeamAssignmentDto`).
public struct TeamMission: Decodable, Equatable, Identifiable, Sendable {
  private struct Person: Decodable {
    let id: String
    let firstName: String
    let lastName: String
    let isOnline: Bool

    var teammate: Teammate {
      Teammate(id: id, firstName: firstName, lastName: lastName, isOnline: isOnline, terms: nil)
    }

    enum CodingKeys: String, CodingKey {
      case id = "technician_profile_id"
      case firstName = "first_name"
      case lastName = "last_name"
      case isOnline = "online"
    }
  }

  public let mission: Mission
  public let technician: Teammate
  /// Vide dès que le technicien est parti
  public let candidates: [Teammate]
  public var id: String { mission.id }

  public var place: String { mission.place.area }

  /// « Karim Benali · En route »
  public var progress: String {
    let stage =
      switch mission.step() {
      case .onSite: "Sur place"
      case .onTheWay, .checkingArrival: "En route"
      case .toStart, .upcoming: "Pas encore parti"
      }
    return "\(technician.name) · \(stage)"
  }

  public init(from decoder: any Decoder) throws {
    mission = try Mission(from: decoder)
    let values = try decoder.container(keyedBy: CodingKeys.self)
    technician = try values.decode(Person.self, forKey: .technician).teammate
    candidates = try values.decode([Person].self, forKey: .candidates).map(\.teammate)
  }

  private enum CodingKeys: String, CodingKey {
    case technician
    case candidates = "reassign_candidates"
  }
}

/// Demandes et missions d'une équipe, pour la personne qui choisit qui intervient. Tout se confirme en ligne : le client
/// est prévenu.
@MainActor
@Observable
public final class TeamDispatchScreen {
  public struct Content: Equatable, Sendable {
    public let offers: [TeamOffer]
    public let missions: [TeamMission]
    /// Dernière lecture échouée : l'écran n'est peut-être plus à jour
    public fileprivate(set) var warning: String?
  }

  public enum State: Equatable, Sendable {
    case loading
    case loaded(Content)
    case failed(message: String)
  }

  public private(set) var state = State.loading
  public private(set) var isAssigning = false
  public private(set) var error: String?
  /// « Demande confiée à Karim »
  public private(set) var notice: String?

  private let session: AppSession
  private let organizationID: String
  /// Par proposition, la même à chaque essai : une réponse perdue n'engage pas deux fois
  private var keys: [String: String] = [:]

  public init(session: AppSession, organizationID: String) {
    self.session = session
    self.organizationID = organizationID
  }

  /// Écran affiché : une demande peut être prise par une autre équipe.
  public func follow(every interval: Duration = .seconds(30)) async {
    while !Task.isCancelled {
      if !isAssigning { await refresh() }
      try? await Task.sleep(for: interval)
    }
  }

  public func refresh() async {
    if case .failed = state { state = .loading }
    do throws(APIError) {
      let offers = try await session.api.teamOffers(organizationID)
      let missions = try await session.api.teamMissions(organizationID)
      state = .loaded(Content(offers: offers, missions: missions))
    } catch {
      guard !Task.isCancelled else { return }
      if error == .sessionEnded { return session.end() }
      if case .loaded(var content) = state {
        content.warning = error.message
        state = .loaded(content)
      } else {
        state = .failed(message: error.message)
      }
    }
  }

  /// Accepte la demande au nom du technicien choisi.
  public func assign(_ offer: TeamOffer, to person: Teammate) async {
    let key = keys[person.id] ?? UUID().uuidString
    keys[person.id] = key
    await change("Demande confiée à \(person.firstName)") { api throws(APIError) in
      _ = try await api.accept(offerID: person.id, key: key)
    }
  }

  /// Avant le départ seulement : même prix, même code d'arrivée.
  public func reassign(_ mission: TeamMission, to person: Teammate) async {
    await change("Mission confiée à \(person.firstName)") { api throws(APIError) in
      try await api.reassign(missionID: mission.id, to: person.id)
    }
  }

  private func change(
    _ success: String, _ action: @MainActor (APIClient) async throws(APIError) -> Void
  ) async {
    guard !isAssigning else { return }
    isAssigning = true
    error = nil
    notice = nil
    defer { isAssigning = false }
    do throws(APIError) {
      try await action(session.api)
      notice = success
      await refresh()
    } catch {
      switch error {
      case .sessionEnded: session.end()
      case .refused(409, "offer_not_available", _):
        self.error = "Trop tard : cette demande n'est plus disponible."
        await refresh()
      case .refused(409, _, _):
        self.error = error.message
        await refresh()
      default: self.error = error.message
      }
    }
  }
}

extension APIClient {
  /// `GET /v1/organizations/{id}/team-offers`
  func teamOffers(_ organizationID: String) async throws(APIError) -> [TeamOffer] {
    let page: Page<TeamOffer> = try await send(
      "GET", "v1/organizations/\(organizationID)/team-offers"
    ).decoded()
    return page.items
  }

  /// `GET /v1/organizations/{id}/team-assignments`
  func teamMissions(_ organizationID: String) async throws(APIError) -> [TeamMission] {
    let page: Page<TeamMission> = try await send(
      "GET", "v1/organizations/\(organizationID)/team-assignments"
    ).decoded()
    return page.items
  }

  /// `POST /v1/assignments/{id}/reassign`
  func reassign(missionID: String, to profileID: String) async throws(APIError) {
    _ = try await send(
      "POST", "v1/assignments/\(missionID)/reassign", body: ["technician_profile_id": profileID])
  }
}
