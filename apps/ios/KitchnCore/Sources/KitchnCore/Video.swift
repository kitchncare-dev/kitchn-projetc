import Foundation

#if canImport(FoundationNetworking)
  import FoundationNetworking
#endif

/// Vidéo à envoyer : une copie sur le disque, effacée dès que plus rien ne s'en sert. Trop lourde pour la mémoire.
public final class UploadedVideo: Equatable, Identifiable, Sendable {
  public let id = UUID()
  public let url: URL
  let type: String
  let size: Int

  /// `nil` si le format n'est pas celui d'un iPhone, ou si la copie échoue.
  public init?(copying source: URL) {
    switch source.pathExtension.lowercased() {
    case "mov", "qt": type = "video/quicktime"
    case "mp4", "m4v": type = "video/mp4"
    default: return nil
    }
    let copy = FileManager.default.temporaryDirectory
      .appending(path: "\(UUID().uuidString).\(source.pathExtension)")
    let attributes = try? FileManager.default.attributesOfItem(atPath: source.path)
    guard let size = attributes?[.size] as? Int, size > 0,
      (try? FileManager.default.copyItem(at: source, to: copy)) != nil
    else { return nil }
    self.size = size
    url = copy
  }

  deinit { try? FileManager.default.removeItem(at: url) }

  public static func == (one: UploadedVideo, other: UploadedVideo) -> Bool { one === other }
}

/// Limites données par l'API (`GET /v1/me/media-capabilities`).
public struct VideoLimits: Decodable, Equatable, Sendable {
  /// `false` : le serveur ne reçoit pas de vidéo, le choix n'est pas proposé
  let isEnabled: Bool
  /// En secondes
  public let maximumDuration: Int
  let maximumSize: Int

  enum CodingKeys: String, CodingKey {
    case isEnabled = "enabled"
    case maximumDuration = "max_duration_s"
    case maximumSize = "max_bytes"
  }

  /// Vidéo trop longue : ce qui en sera envoyé, à dire avant l'envoi. `nil` si elle part entière, ou si sa durée est
  /// illisible : le serveur la coupe alors lui-même.
  public func shorteningNotice(lasting seconds: Double?) -> String? {
    // Une demi-seconde de tolérance : les téléphones arrondissent la durée affichée
    guard let seconds, seconds.isFinite, seconds > Double(maximumDuration) + 0.5 else { return nil }
    return "Seules les \(maximumDuration) premières secondes de cette vidéo seront envoyées."
  }

  /// Raison de ne pas envoyer cette vidéo ; `nil` si elle peut partir.
  public func refusal(of video: UploadedVideo) -> String? {
    if video.size > maximumSize {
      return
        "Cette vidéo est trop lourde (\(maximumSize / 1_048_576) Mo au plus). Raccourcissez-la dans Photos."
    }
    return nil
  }
}

/// Média joint à un message : une photo ou une vidéo.
public enum Attachment: Equatable, Sendable {
  case photo(UploadedFile)
  case video(UploadedVideo)
}

extension APIClient {
  func videoLimits() async throws(APIError) -> VideoLimits {
    let capabilities: MediaCapabilities = try await send("GET", "v1/me/media-capabilities")
      .decoded()
    return capabilities.video
  }

  /// Dépose la vidéo directement au stockage (ADR 0026) et renvoie son identifiant. `path` : la demande, ou ses messages. Le jeton n'y est jamais envoyé.
  func deposit(
    _ video: UploadedVideo, path: String, progress: @escaping @Sendable (Double) -> Void
  ) async throws(APIError) -> String {
    let session: VideoSession = try await send(
      "POST", "\(path)/videos", body: VideoDescription(video)
    ).decoded()
    // API lancée en local : elle garde les vidéos en mémoire, rien à déposer
    if session.url.scheme != "memory" {
      try await upload(video.url, type: video.type, to: session.url, progress: progress)
    }
    return session.id
  }

  /// Crée le message d'une vidéo déposée ; elle est ensuite convertie en quelques minutes.
  func complete(
    videoID: String, text: String, to conversation: ConversationID, key: String
  ) async throws(APIError) -> Message {
    let body = ["body": text.isEmpty ? nil : text]
    let path = "\(conversation.path)/videos/\(videoID)/complete"
    return try await send("POST", path, body: body, key: key).decoded()
  }
}

/// Vidéo ajoutée à une demande, pas encore jointe.
public struct DraftVideo: Equatable, Identifiable, Sendable {
  public let video: UploadedVideo
  /// Vidéo raccourcie : ce qui en sera envoyé
  public let notice: String?
  /// Déposée, mais pas encore jointe : un nouvel essai ne la renvoie pas
  var depositedID: String?

  public var id: UUID { video.id }
}

private struct MediaCapabilities: Decodable { let video: VideoLimits }

private struct VideoDescription: Encodable {
  let name: String
  let type: String
  let size: Int

  init(_ video: UploadedVideo) {
    name = "video.\(video.url.pathExtension)"
    type = video.type
    size = video.size
  }

  enum CodingKeys: String, CodingKey {
    case name = "file_name"
    case type = "content_type"
    case size = "size_bytes"
  }
}

private struct VideoSession: Decodable {
  let id: String
  let url: URL

  enum CodingKeys: String, CodingKey {
    case id = "upload_id"
    case url = "upload_url"
  }
}
