import Foundation

/// Photo à envoyer. `key` la suit d'un essai à l'autre : elle n'est jamais jointe deux fois.
public struct UploadedFile: Equatable, Identifiable, Sendable {
  public let id: UUID
  public let data: Data
  let name: String
  let type: String

  /// Photo déjà réduite en JPEG.
  public init(jpeg data: Data) {
    id = UUID()
    self.data = data
    name = "photo.jpg"
    type = "image/jpeg"
  }

  var key: String { id.uuidString }

  /// Corps `multipart/form-data` : un seul champ, `file`.
  func multipart(boundary: String) -> (type: String, body: Data) {
    let head = """
      --\(boundary)\r
      Content-Disposition: form-data; name="file"; filename="\(name)"\r
      Content-Type: \(type)\r
      \r

      """
    let body = Data(head.utf8) + data + Data("\r\n--\(boundary)--\r\n".utf8)
    return ("multipart/form-data; boundary=\(boundary)", body)
  }
}
