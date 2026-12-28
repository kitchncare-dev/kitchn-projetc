import Foundation

/// Mission en cours d'un technicien (`AssignmentDto`).
public struct Mission: Decodable, Equatable, Identifiable, Sendable {
  /// Demande du client, avec l'adresse et le contact
  struct Request: Decodable, Equatable, Sendable {
    let status: RequestStatus
    let urgency: Urgency
    let description: String
    let equipment: EquipmentSheet
    let place: Place
    let feeCents: Int
    let currency: String
    let attachments: [RequestDetails.Attachment]

    init(from decoder: any Decoder) throws {
      let values = try decoder.container(keyedBy: CodingKeys.self)
      status = try values.decode(RequestStatus.self, forKey: .status)
      urgency = try Urgency(from: decoder)
      description = try values.decode(String.self, forKey: .description)
      equipment = try values.decode(EquipmentSheet.self, forKey: .equipment)
      place = try values.decode(Place.self, forKey: .place)
      feeCents = try values.decode(Int.self, forKey: .feeCents)
      currency = try values.decode(String.self, forKey: .currency)
      attachments = try values.decode([RequestDetails.Attachment].self, forKey: .attachments)
    }

    enum CodingKeys: String, CodingKey {
      case status, description, equipment, place, currency, attachments
      case feeCents = "technician_fee_cents"
    }
  }

  struct Arrival: Decodable, Equatable, Sendable {
    let status: String
    let method: String?
    let confirmsAt: Date?
    let distance: Double?

    enum CodingKeys: String, CodingKey {
      case status, method
      case confirmsAt = "confirms_at"
      case distance = "last_distance_m"
    }
  }

  struct Lateness: Decodable, Equatable, Sendable {
    let expectedArrivalAt: Date?
    let lateSince: Date?
    let replyBefore: Date?

    enum CodingKeys: String, CodingKey {
      case expectedArrivalAt = "expected_arrival_at"
      case lateSince = "late_since"
      case replyBefore = "reply_before"
    }
  }

  /// Retour chez le client pour une réparation planifiée
  struct ScheduledStart: Decodable, Equatable, Sendable {
    let status: String
    let confirmsAt: Date?

    enum CodingKeys: String, CodingKey {
      case status
      case confirmsAt = "confirms_at"
    }
  }

  public let id: String
  let travelStartedAt: Date?
  let arrival: Arrival
  let lateness: Lateness
  let scheduledStart: ScheduledStart?
  let request: Request
  let allowedActions: [String]

  enum CodingKeys: String, CodingKey {
    case id, arrival, lateness
    case travelStartedAt = "travel_started_at"
    case scheduledStart = "scheduled_start"
    case request = "service_request"
    case allowedActions = "allowed_actions"
  }
}

/// Ce que l'API permet au technicien ; l'application n'en déduit rien d'autre.
public enum MissionAction: String, Sendable {
  case startTravel = "start_travel"
  case confirmOnTheWay = "confirm_on_the_way"
  case withdraw
  case enterCode = "enter_start_code"
  case sendPosition = "send_position"
}

extension Mission {
  /// Avancement, dans les mêmes termes que sur le site (apps/web/lib/technician/mission-step.ts).
  public enum Step: Equatable, Sendable {
    case toStart, upcoming, onTheWay, checkingArrival, onSite

    public var label: String {
      switch self {
      case .toStart: "À démarrer : indiquez votre départ"
      case .upcoming: "À venir"
      case .onTheWay: "En route"
      case .checkingArrival: "Arrivée en cours de confirmation"
      case .onSite: "Sur place : diagnostic et devis"
      }
    }

    /// Le technicien a quelque chose à faire
    public var needsAction: Bool { self == .toStart || self == .onSite }
  }

  public func allows(_ action: MissionAction) -> Bool { allowedActions.contains(action.rawValue) }

  public func step(now: Date = .now) -> Step {
    if request.status == .inProgress || arrival.status == "CONFIRMED" { return .onSite }
    if arrival.status == "CHECKING" { return .checkingArrival }
    if travelStartedAt != nil { return .onTheWay }
    return isUpcoming(now: now) ? .upcoming : .toStart
  }

  /// Planifiée un autre jour et pas commencée. Le jour même, elle redevient une mission à démarrer.
  private func isUpcoming(now: Date) -> Bool {
    guard urgency.isScheduled, let date = urgency.scheduledFor,
      (scheduledStart?.status ?? "NOT_ON_SITE") == "NOT_ON_SITE"
    else { return false }
    return date > now && date.day != now.day
  }

  public var equipment: EquipmentSheet { request.equipment }
  public var urgency: Urgency { request.urgency }
  public var place: Place { request.place }
  public var description: String { request.description }
  public var fee: String { money(request.feeCents, currency: request.currency) }

  /// En trajet : la position se partage, du départ à l'arrivée confirmée.
  var isTravelling: Bool {
    travelStartedAt != nil && arrival.status != "CONFIRMED"
      && allows(.sendPosition)
  }

  /// Réparation planifiée, pas encore démarrée : la présence sur place peut remplacer le code du client.
  public var canConfirmPresence: Bool { scheduledStart != nil && allows(.sendPosition) }
  public var isPresenceConfirmed: Bool { scheduledStart?.status == "CONFIRMED" }

  public var presence: String {
    switch scheduledStart?.status {
    case "CONFIRMED":
      return "Présence confirmée : démarrez sans code tant que vous restez sur place."
    case "CHECKING":
      let time = scheduledStart?.confirmsAt.map { "vers \($0.time)" } ?? "bientôt"
      return "Vous êtes sur place : démarrage sans code possible \(time) si vous y restez."
    default:
      return "Sans code, votre position confirme votre présence après quelques minutes sur place."
    }
  }

  /// Parti et pas encore arrivé : un souci de position se dit.
  public var isOnTheWay: Bool { travelStartedAt != nil && step() != .onSite }

  /// Où en est l'arrivée d'après les positions reçues par l'API ; rien tant qu'elle n'en a pas.
  public var arrivalProgress: String? {
    switch arrival.status {
    case "CHECKING":
      return arrival.confirmsAt.map {
        "Vous êtes sur place : arrivée confirmée vers \($0.time) si vous y restez."
      }
    case "CONFIRMED": return nil
    default:
      return arrival.distance.map { meters in
        let french = Locale(identifier: "fr_FR")
        let distance =
          meters >= 1000
          ? "\((meters / 1000).formatted(.number.precision(.fractionLength(1)).locale(french))) km"
          : "\(Int(meters.rounded())) m"
        return "À \(distance) de l'adresse."
      }
    }
  }

  /// « En route depuis 14:05 »
  public var travel: String? { travelStartedAt.map { "En route depuis \($0.time)" } }

  public var expectedArrival: String? {
    lateness.expectedArrivalAt.map {
      let isLate = lateness.lateSince != nil
      return "Arrivée prévue vers \($0.time)\(isLate ? " (retard signalé au client)" : "")"
    }
  }

  /// L'API demande si le technicien est toujours en route ; sans réponse à temps, la mission est proposée à d'autres.
  public var lateQuestion: String? {
    guard allows(.confirmOnTheWay), let limit = lateness.replyBefore else { return nil }
    return
      "Votre heure d'arrivée prévue est dépassée. Confirmez avant \(limit.time), sinon la demande sera proposée à d'autres techniciens."
  }

  public var confirmedArrival: String? {
    guard arrival.status == "CONFIRMED" else { return nil }
    return arrival.method == "CODE"
      ? "Arrivée confirmée par le code du client : il est prévenu."
      : "Arrivée confirmée : le client est prévenu."
  }

  public var attachments: [Media] {
    request.attachments.map {
      $0.file.media(path: "v1/assignments/\(id)/attachments/\($0.id)/download")
    }
  }

  /// Photo jointe par le client pour trouver l'entrée
  public var accessPhoto: Media? {
    guard place.hasAccessPhoto == true else { return nil }
    return Media(path: "v1/assignments/\(id)/access-photo", type: "image/jpeg", state: .ready)
  }
}
