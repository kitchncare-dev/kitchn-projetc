import Foundation
import Observation

/// Mission terminée (`MissionHistoryItemDto`) : ni contact ni consignes d'accès.
public struct PastMission: Decodable, Equatable, Identifiable, Sendable {
  public let id: String
  public let equipmentName: String
  public let description: String
  public let place: Place
  let assignedAt: Date
  let completedAt: Date
  let feeCents: Int?
  let outcomeCode: String

  public var completed: String { "Terminée le \(completedAt.day)" }
  public var accepted: String { assignedAt.dayAndTime }
  public var fee: String? { feeCents.map { money($0, currency: nil) } }
  public var outcome: String? {
    switch outcomeCode {
    case "INTERVENTION": "Réparation faite"
    case "REPORT_ONLY": "Clôturée avec le rapport"
    default: nil
    }
  }

  enum CodingKeys: String, CodingKey {
    case id, description, place
    case equipmentName = "equipment_name"
    case assignedAt = "assigned_at"
    case completedAt = "completed_at"
    case feeCents = "technician_fee_cents"
    case outcomeCode = "outcome"
  }
}

/// Historique des missions du technicien.
@MainActor
@Observable
public final class PastMissionList {
  public struct Content: Equatable, Sendable {
    public fileprivate(set) var missions: [PastMission]
    public fileprivate(set) var hasMore: Bool
    /// Dernière lecture échouée : la liste affichée n'est peut-être plus à jour
    public fileprivate(set) var warning: String?
  }

  public enum State: Equatable, Sendable {
    case loading
    case loaded(Content)
    case failed(message: String)
  }

  private static let pageSize = 20

  public private(set) var state = State.loading
  private let session: AppSession
  private var isLoadingMore = false

  public init(session: AppSession) { self.session = session }

  private var content: Content? {
    if case .loaded(let content) = state { content } else { nil }
  }

  public func refresh() async {
    if case .failed = state { state = .loading }
    do throws(APIError) {
      let missions = try await session.api.pastMissions(limit: Self.pageSize, offset: 0)
      state = .loaded(Content(missions: missions, hasMore: missions.count == Self.pageSize))
    } catch {
      show(error)
    }
  }

  /// La suite, quand la personne arrive au bout.
  public func loadMore() async {
    guard !isLoadingMore, let shown = content, shown.hasMore else { return }
    isLoadingMore = true
    defer { isLoadingMore = false }
    do throws(APIError) {
      let next = try await session.api.pastMissions(
        limit: Self.pageSize, offset: shown.missions.count)
      guard var content else { return }
      // Une mission terminée entre-temps décale les pages
      let known = Set(content.missions.map(\.id))
      content.missions += next.filter { !known.contains($0.id) }
      content.hasMore = next.count == Self.pageSize
      content.warning = nil
      state = .loaded(content)
    } catch {
      show(error)
    }
  }

  private func show(_ error: APIError) {
    guard !Task.isCancelled else { return }
    if error == .sessionEnded { return session.end() }
    if var content {
      content.warning = error.message
      state = .loaded(content)
    } else {
      state = .failed(message: error.message)
    }
  }
}

/// Ce qui a été fait pendant une mission terminée. Chaque partie peut manquer.
@MainActor
@Observable
public final class PastMissionScreen {
  public struct Details: Equatable, Sendable {
    public fileprivate(set) var diagnosis: Diagnosis?
    public fileprivate(set) var quote: Quote?
    public fileprivate(set) var intervention: InterventionReport?
    public fileprivate(set) var review: ReceivedReview?
  }

  public let mission: PastMission
  /// `nil` jusqu'à la première lecture
  public private(set) var details: Details?
  /// Une partie n'a pas pu être lue : à distinguer d'une partie qui n'existe pas
  public private(set) var isIncomplete = false
  public private(set) var unreadMessages: Int?
  public private(set) var isReporting = false
  public private(set) var reportError: String?
  private let session: AppSession

  public init(session: AppSession, mission: PastMission) {
    self.session = session
    self.mission = mission
  }

  public var conversation: ConversationID { .assignment(mission.id) }

  public func photos(_ kind: PhotoKind) -> [Media] {
    details?.intervention?.photos(kind, missionID: mission.id).map(\.media) ?? []
  }

  /// Rend `true` si l'administration est saisie.
  public func reportReview(reason: String) async -> Bool {
    guard !isReporting else { return false }
    isReporting = true
    reportError = nil
    defer { isReporting = false }
    let reason = reason.trimmingCharacters(in: .whitespacesAndNewlines)
    do throws(APIError) {
      details?.review = try await session.api.reportReview(
        missionID: mission.id, reason: reason.isEmpty ? nil : String(reason.prefix(1000)))
      return true
    } catch {
      if error == .sessionEnded { session.end() } else { reportError = error.message }
      return false
    }
  }

  public func refresh() async {
    let id = mission.id
    async let diagnosis = session.api.diagnosis(missionID: id)
    async let quote = session.api.quote(missionID: id)
    async let intervention = session.api.intervention(missionID: id)
    async let review = session.api.receivedReview(missionID: id)
    async let unread = session.api.unreadMessages(conversation)
    var details = details ?? Details()
    var failures: [any Error] = []
    do { details.diagnosis = try await diagnosis } catch { failures.append(error) }
    do { details.quote = try await quote } catch { failures.append(error) }
    do { details.intervention = try await intervention } catch { failures.append(error) }
    do { details.review = try await review } catch { failures.append(error) }
    unreadMessages = await unread
    guard !Task.isCancelled else { return }
    if failures.contains(where: { $0 as? APIError == .sessionEnded }) { return session.end() }
    self.details = details
    isIncomplete = !failures.isEmpty
  }
}
