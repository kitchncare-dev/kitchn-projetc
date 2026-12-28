import Foundation
import Observation

public enum PhotoKind: String, CaseIterable, Sendable {
  case before = "BEFORE"
  case after = "AFTER"

  public var label: String { self == .before ? "Avant" : "Après" }
}

/// Photos d'une intervention en cours d'envoi, une à la fois. Celle qui échoue reste là, à renvoyer ou à abandonner.
@MainActor
@Observable
public final class InterventionPhotos {
  public struct Upload: Equatable, Identifiable, Sendable {
    public let photo: UploadedFile
    public let kind: PhotoKind
    public fileprivate(set) var error: String?

    public var id: UUID { photo.id }
  }

  public private(set) var uploads: [Upload] = []
  /// Photo en cours de retrait
  public private(set) var removingID: String?
  public private(set) var error: String?

  private let session: AppSession
  private let missionID: String
  private var isSending = false
  /// Compte rendu rendu par l'API après chaque changement
  @ObservationIgnored var onChange: (InterventionReport) -> Void = { _ in }

  init(session: AppSession, missionID: String) {
    self.session = session
    self.missionID = missionID
  }

  public func uploads(_ kind: PhotoKind) -> [Upload] { uploads.filter { $0.kind == kind } }
  public var isUploading: Bool { uploads.contains { $0.error == nil } }

  public func add(_ photo: UploadedFile, _ kind: PhotoKind) async {
    uploads.append(Upload(photo: photo, kind: kind))
    await sendAll()
  }

  public func retry(_ id: UUID) async {
    guard let index = uploads.firstIndex(where: { $0.id == id }) else { return }
    uploads[index].error = nil
    await sendAll()
  }

  public func discard(_ id: UUID) { uploads.removeAll { $0.id == id && $0.error != nil } }

  public func remove(_ photoID: String) async {
    guard removingID == nil else { return }
    removingID = photoID
    error = nil
    defer { removingID = nil }
    do throws(APIError) {
      onChange(try await session.api.remove(photoID: photoID, missionID: missionID))
    } catch {
      if error == .sessionEnded { session.end() } else { self.error = error.message }
    }
  }

  private func sendAll() async {
    guard !isSending else { return }
    isSending = true
    defer { isSending = false }
    while let next = uploads.first(where: { $0.error == nil }) {
      do throws(APIError) {
        let report = try await session.api.add(
          photo: next.photo, kind: next.kind, missionID: missionID)
        uploads.removeAll { $0.id == next.id }
        onChange(report)
      } catch {
        if error == .sessionEnded { return session.end() }
        guard let index = uploads.firstIndex(where: { $0.id == next.id }) else { continue }
        uploads[index].error = error.message
      }
    }
  }
}
