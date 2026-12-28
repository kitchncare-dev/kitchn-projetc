import Foundation

#if canImport(FoundationNetworking)
  import FoundationNetworking
#endif

/// Photo ou vidéo gardée par l'API : jointe à une demande, à un compte rendu ou à un message.
public struct Media: Equatable, Identifiable, Sendable {
  public enum State: Equatable, Sendable {
    case ready
    /// Vidéo en cours de conversion
    case preparing
    case failed
    /// Effacée à la fin de sa conservation (7 jours après la clôture)
    case expired
  }

  /// Route de l'API qui donne un lien temporaire
  let path: String
  let type: String
  public let state: State

  public var id: String { path }
  public var isVideo: Bool { type.hasPrefix("video/") }

  /// Extension du fichier ouvert dans la visionneuse du système
  public var fileExtension: String {
    switch type {
    case "image/png": "png"
    case "image/webp": "webp"
    case "image/heic", "image/heif": "heic"
    case "video/quicktime": "mov"
    case _ where isVideo: "mp4"
    default: "jpg"
    }
  }
}

/// Champs communs à tous les médias de l'API.
struct StoredMedia: Decodable, Equatable, Sendable {
  let type: String
  let expired: Bool
  /// Absent pour les photos d'un compte rendu, toujours prêtes
  let status: String?

  func media(path: String) -> Media {
    let state: Media.State =
      switch status {
      case _ where expired: .expired
      case "UPLOADING", "PENDING", "PROCESSING": .preparing
      case "FAILED": .failed
      default: .ready
      }
    return Media(path: path, type: type, state: state)
  }

  enum CodingKeys: String, CodingKey {
    case expired, status
    case type = "mime_type"
  }
}

/// Médias déjà téléchargés, gardés en mémoire seulement, le temps d'un écran.
@MainActor
public final class MediaLibrary {
  private let session: AppSession
  private let cache = NSCache<NSString, NSData>()

  public init(session: AppSession) {
    self.session = session
    cache.totalCostLimit = 50_000_000
  }

  public func data(_ media: Media) async throws(APIError) -> Data {
    let key = media.path as NSString
    if let known = cache.object(forKey: key) { return known as Data }
    let data = try await session.api.download(media)
    cache.setObject(data as NSData, forKey: key, cost: data.count)
    return data
  }
}

extension APIClient {
  /// L'API donne un lien valable cinq minutes, vers le stockage : le jeton de session n'y est jamais envoyé.
  func download(_ media: Media) async throws(APIError) -> Data {
    let link: DownloadLink = try await send("GET", media.path).decoded()
    return try await fetch(link.url)
  }
}

private struct DownloadLink: Decodable { let url: URL }
