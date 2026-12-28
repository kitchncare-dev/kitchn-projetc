import Foundation
import Observation

/// État en ligne d'un technicien (`OnlineStatusDto`) : pendant ses horaires, ou 30 minutes après un appui.
public struct OnlineStatus: Decodable, Equatable, Sendable {
  public let isOnline: Bool
  let until: Date?
  let pausedUntil: Date?

  /// Fin prévue de l'état : le passer demande une relecture
  var end: Date? { isOnline ? until : pausedUntil }

  public var title: String { isOnline ? "En ligne" : "Hors ligne" }

  public var detail: String {
    if isOnline {
      let end = until.map { ", jusqu'à \($0.time)" } ?? ""
      return "Vous pouvez accepter les demandes\(end)."
    }
    if let pausedUntil { return "En pause jusqu'à \(pausedUntil.time)." }
    return "Passez en ligne pour accepter une demande."
  }

  enum CodingKeys: String, CodingKey {
    case until
    case isOnline = "online"
    case pausedUntil = "paused_until"
  }
}

/// Présence du technicien, commune à tout son espace. L'état affiché est celui que l'API a enregistré.
@MainActor
@Observable
public final class Presence {
  /// `nil` : pas encore lu
  public private(set) var status: OnlineStatus?
  public private(set) var isChanging = false
  public private(set) var error: String?

  private static let heartbeat = Duration.seconds(5 * 60)
  private let session: AppSession

  public init(session: AppSession) { self.session = session }

  /// Tant que l'application est à l'écran : l'activité prolonge un passage en ligne, sans jamais en rétablir un échu.
  public func follow(now: () -> Date = { .now }) async {
    while !Task.isCancelled {
      // Un appui en cours de traitement a le dernier mot
      if !isChanging {
        do throws(APIError) {
          let next = try await session.api.reportPresence()
          if !isChanging { status = next }
        } catch {
          if error == .sessionEnded, !Task.isCancelled { return session.end() }
        }
      }
      var pause = Self.heartbeat
      if let end = status?.end {
        let left = end.timeIntervalSince(now()) + 1
        if left > 0 { pause = min(pause, .seconds(left)) }
      }
      try? await Task.sleep(for: pause)
    }
  }

  /// Rend `true` si l'API a enregistré le changement.
  @discardableResult
  public func set(online: Bool) async -> Bool {
    guard !isChanging else { return false }
    isChanging = true
    error = nil
    defer { isChanging = false }
    do throws(APIError) {
      status = try await session.api.set(online: online)
      return true
    } catch {
      if error == .sessionEnded { session.end() } else { self.error = error.message }
      return false
    }
  }
}
