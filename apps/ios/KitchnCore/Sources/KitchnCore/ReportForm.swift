import Foundation
import Observation

/// Rapport du technicien sur place, envoyé une seule fois, avant le devis.
@MainActor
@Observable
public final class ReportForm {
  struct Draft: Codable, Equatable {
    var isCauseIdentified: Bool?
    var findings = ""
  }

  public static let maximumLength = 4000

  public var isCauseIdentified: Bool? {
    get { draft.isCauseIdentified }
    set { draft.isCauseIdentified = newValue }
  }
  public var findings: String {
    get { draft.findings }
    set { draft.findings = String(newValue.prefix(Self.maximumLength)) }
  }
  public private(set) var isSending = false
  public private(set) var isSent = false
  public private(set) var error: String?

  private var draft: Draft {
    didSet { session.drafts.write(draft, key) }
  }
  private let session: AppSession
  private let missionID: String
  private var key: String { "report-\(missionID)" }

  public init(session: AppSession, missionID: String) {
    self.session = session
    self.missionID = missionID
    draft = session.drafts.read("report-\(missionID)") ?? Draft()
  }

  public func send() async {
    guard !isSending, !isSent else { return }
    let findings = findings.trimmingCharacters(in: .whitespacesAndNewlines)
    guard let isCauseIdentified else {
      error = "Indiquez si la cause est trouvée."
      return
    }
    guard !findings.isEmpty else {
      error = "Décrivez ce que vous avez constaté."
      return
    }
    isSending = true
    error = nil
    defer { isSending = false }
    do throws(APIError) {
      try await session.api.report(
        missionID: missionID, isCauseIdentified: isCauseIdentified, findings: findings)
      session.drafts.remove(key)
      isSent = true
    } catch {
      if error == .sessionEnded { session.end() } else { self.error = error.message }
    }
  }
}
