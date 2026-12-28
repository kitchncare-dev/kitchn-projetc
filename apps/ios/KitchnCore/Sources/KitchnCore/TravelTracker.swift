import Foundation
import Observation

/// Position du téléphone (`PositionDto`).
public struct Position: Encodable, Equatable, Sendable {
  let latitude: Double
  let longitude: Double
  /// En mètres
  let accuracy: Int?

  public init(latitude: Double, longitude: Double, accuracy: Double?) {
    self.latitude = latitude
    self.longitude = longitude
    // Négative quand le téléphone ne la connaît pas
    self.accuracy = accuracy.flatMap { $0 >= 0 ? Int(min($0, 100_000).rounded()) : nil }
  }

  enum CodingKeys: String, CodingKey {
    case latitude, longitude
    case accuracy = "accuracy_m"
  }
}

public enum LocatorUpdate: Equatable, Sendable {
  case position(Position)
  /// La personne refuse de partager sa position
  case denied
  /// Position volontairement approximative : trop loin du compte pour confirmer une arrivée
  case imprecise
  case unavailable
}

/// Le GPS du téléphone, vu par la logique. Il demande lui-même l'autorisation au premier besoin.
@MainActor
public protocol Locator: AnyObject {
  /// Position du moment, si le téléphone la donne vite
  func current() async -> Position?
  /// Suite des positions, application en arrière-plan comprise ; le GPS s'arrête avec la lecture
  func updates() -> AsyncStream<LocatorUpdate>
}

/// Partage la position du départ à l'arrivée confirmée et, à la demande du technicien, pour confirmer sa présence avant
/// une réparation planifiée ; jamais en dehors. Vit aussi longtemps que
/// l'espace technicien, pour continuer quand la mission n'est plus à l'écran.
@MainActor
@Observable
public final class TravelTracker {
  /// Mission dont le trajet est partagé
  public private(set) var missionID: String?
  /// Dernier état rendu par l'API en réponse à une position
  public private(set) var mission: Mission?
  /// Pourquoi l'arrivée ne se confirmera pas toute seule
  public private(set) var problem: String?
  /// Le problème se règle dans les réglages du téléphone
  public private(set) var needsSettings = false

  /// Fin du partage demandé pour confirmer une présence ; `nil` pendant un trajet
  private var presenceLimit: Date?
  public var isConfirmingPresence: Bool { presenceLimit != nil }

  /// Le partage demandé s'arrête seul : le technicien peut oublier de démarrer
  static let maximumPresence: TimeInterval = 30 * 60

  private let session: AppSession
  private let locator: any Locator
  private let interval: Duration
  private var latest: Position?
  /// Mission dont l'API ne veut pas les positions : inutile d'insister
  private var refusedID: String?
  private var isSending = false
  private var tasks: [Task<Void, Never>] = []

  /// Une minute entre deux envois : l'API confirme l'arrivée après dix minutes sur place.
  public init(session: AppSession, locator: any Locator, every interval: Duration = .seconds(60)) {
    self.session = session
    self.locator = locator
    self.interval = interval
  }

  /// À l'ouverture de l'application : reprend un trajet commencé avant sa fermeture.
  public func resume() async {
    guard missionID == nil, let missions = try? await session.api.missions() else { return }
    if let mission = missions.first(where: \.isTravelling) { update(mission) }
  }

  /// À chaque état de mission lu : commence, continue ou arrête le partage.
  func update(_ mission: Mission) {
    if mission.isTravelling {
      if missionID != mission.id, refusedID != mission.id { start(mission.id) }
    } else if !(isConfirmingPresence && mission.canConfirmPresence) {
      stop(mission.id)
    }
  }

  /// Demandé par le technicien, revenu pour une réparation planifiée.
  public func confirmPresence(_ mission: Mission, now: Date = .now) {
    guard mission.canConfirmPresence else { return }
    start(mission.id)
    presenceLimit = now.addingTimeInterval(Self.maximumPresence)
  }

  func currentPosition() async -> Position? { await locator.current() }

  /// Mission terminée ou retirée.
  func stop(_ id: String) {
    if missionID == id { stop() }
  }

  public func stop() {
    for task in tasks { task.cancel() }
    tasks = []
    missionID = nil
    presenceLimit = nil
    latest = nil
    problem = nil
    needsSettings = false
  }

  private func start(_ id: String) {
    stop()
    missionID = id
    let updates = locator.updates()
    let interval = interval
    tasks = [
      Task { [weak self] in
        for await update in updates {
          guard let self else { return }
          await receive(update)
        }
      },
      // Le téléphone se tait quand il ne bouge plus : c'est justement sur place qu'il faut continuer d'envoyer
      Task { [weak self] in
        while !Task.isCancelled {
          try? await Task.sleep(for: interval)
          guard !Task.isCancelled, let self else { return }
          await send()
        }
      },
    ]
  }

  private func receive(_ update: LocatorUpdate) async {
    needsSettings = update == .denied || update == .imprecise
    switch update {
    case .position(let position):
      let isFirst = latest == nil
      latest = position
      problem = nil
      if isFirst { await send() }
    case .denied:
      problem =
        "Position non partagée : autorisez-la dans Réglages, ou saisissez le code du client à l'arrivée."
    case .imprecise:
      problem =
        "Position approximative : activez « Position exacte » dans Réglages, ou saisissez le code du client à l'arrivée."
    case .unavailable:
      if latest == nil {
        problem = "Position introuvable pour le moment. Le code du client reste possible."
      }
    }
  }

  /// Une position vaut pour l'instant présent : sans réseau elle n'est pas gardée, la suivante partira.
  private func send() async {
    guard let id = missionID, let latest, !isSending else { return }
    if let presenceLimit, presenceLimit < .now { return stop() }
    isSending = true
    defer { isSending = false }
    do throws(APIError) {
      let mission = try await session.api.send(position: latest, missionID: id)
      guard missionID == id else { return }
      self.mission = mission
      update(mission)
    } catch {
      guard missionID == id, !Task.isCancelled else { return }
      switch error {
      case .sessionEnded:
        stop()
        session.end()
      case .refused(409, "establishment_not_located", let message):
        stop()
        refusedID = id
        problem = message
      case .refused(403, _, _), .refused(404, _, _), .refused(409, _, _):
        stop()
        refusedID = id
      default: break
      }
    }
  }
}
