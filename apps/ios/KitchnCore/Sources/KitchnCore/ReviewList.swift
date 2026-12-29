import Foundation
import Observation

/// Avis reçu, avec la mission notée.
public struct ReviewItem: Decodable, Equatable, Identifiable, Sendable {
  public let id: String
  let missionID: String
  public fileprivate(set) var received: ReceivedReview

  public init(from decoder: any Decoder) throws {
    let values = try decoder.container(keyedBy: CodingKeys.self)
    id = try values.decode(String.self, forKey: .id)
    missionID = try values.decode(String.self, forKey: .missionID)
    received = try ReceivedReview(from: decoder)
  }

  private enum CodingKeys: String, CodingKey {
    case id
    case missionID = "assignment_id"
  }
}

/// `PaginatedReceivedReviewsDto`
struct ReviewPage: Decodable, Sendable {
  let items: [ReviewItem]
  let total: Int
  let punctuality: Double?
  let competence: Double?

  enum CodingKeys: String, CodingKey {
    case items, total
    case punctuality = "punctuality_average"
    case competence = "competence_average"
  }
}

/// Avis reçus par le technicien et ses moyennes, calculées par l'API.
@MainActor
@Observable
public final class ReviewList {
  public struct Content: Equatable, Sendable {
    public fileprivate(set) var items: [ReviewItem]
    let total: Int
    /// « 4,5 / 5 »
    public let punctuality: String?
    public let competence: String?
    /// Dernière lecture échouée : la liste n'est peut-être plus à jour
    public fileprivate(set) var warning: String?

    public var hasMore: Bool { items.count < total }
    public var count: String { "Sur \(total) avis" }
  }

  public enum State: Equatable, Sendable {
    case loading
    case loaded(Content)
    case failed(message: String)
  }

  private static let pageSize = 20

  public private(set) var state = State.loading
  public private(set) var isReporting = false
  public private(set) var reportError: String?
  private var isLoadingMore = false
  private let session: AppSession

  public init(session: AppSession) { self.session = session }

  private var content: Content? { if case .loaded(let content) = state { content } else { nil } }

  public func refresh() async {
    if case .failed = state { state = .loading }
    do throws(APIError) {
      state = .loaded(Self.content(try await session.api.reviews(limit: Self.pageSize, offset: 0)))
    } catch {
      show(error)
    }
  }

  public func loadMore() async {
    guard !isLoadingMore, let shown = content, shown.hasMore else { return }
    isLoadingMore = true
    defer { isLoadingMore = false }
    do throws(APIError) {
      let page = try await session.api.reviews(limit: Self.pageSize, offset: shown.items.count)
      guard let before = content else { return }
      // Un avis reçu entre-temps décale les pages
      let known = Set(before.items.map(\.id))
      var next = Self.content(page)
      next.items = before.items + page.items.filter { !known.contains($0.id) }
      state = .loaded(next)
    } catch {
      show(error)
    }
  }

  public func clearReportError() { reportError = nil }

  /// Rend `true` si l'administration est saisie.
  public func report(_ item: ReviewItem, reason: String) async -> Bool {
    guard !isReporting else { return false }
    isReporting = true
    reportError = nil
    defer { isReporting = false }
    do throws(APIError) {
      let updated = try await session.api.reportReview(
        missionID: item.missionID, reason: reason.filled.map { String($0.prefix(1000)) })
      if var content, let index = content.items.firstIndex(where: { $0.id == item.id }) {
        content.items[index].received = updated
        state = .loaded(content)
      }
      return true
    } catch {
      if error == .sessionEnded { session.end() } else { reportError = error.message }
      return false
    }
  }

  private static func content(_ page: ReviewPage) -> Content {
    func label(_ average: Double?) -> String? {
      average.map {
        "\($0.formatted(.number.precision(.fractionLength(1)).locale(.french))) / 5"
      }
    }
    return Content(
      items: page.items, total: page.total, punctuality: label(page.punctuality),
      competence: label(page.competence))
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

extension APIClient {
  /// `GET /v1/me/reviews`, le plus récent d'abord
  func reviews(limit: Int, offset: Int) async throws(APIError) -> ReviewPage {
    let query = [
      URLQueryItem(name: "limit", value: String(limit)),
      URLQueryItem(name: "offset", value: String(offset)),
    ]
    return try await send("GET", "v1/me/reviews", query: query).decoded()
  }
}
