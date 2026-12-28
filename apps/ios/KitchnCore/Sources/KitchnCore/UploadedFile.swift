import Foundation

/// Photo à envoyer. `key` la suit d'un essai à l'autre : elle n'est jamais jointe deux fois.
public struct UploadedFile: Equatable, Identifiable, Sendable {
  public let id: UUID
  public let data: Data
  let name: String
  let type: String
  /// Texte envoyé avec la photo d'un message
  private var caption = ""

  /// Photo déjà réduite en JPEG.
  public init(jpeg data: Data) {
    id = UUID()
    self.data = data
    name = "photo.jpg"
    type = "image/jpeg"
  }

  var key: String { id.uuidString }

  func captioned(_ text: String) -> UploadedFile {
    var copy = self
    copy.caption = text
    return copy
  }

  /// Corps `multipart/form-data` : `body` s'il y a un texte, puis `file`.
  func multipart(boundary: String) -> (type: String, body: Data) {
    let text = """
      --\(boundary)\r
      Content-Disposition: form-data; name="body"\r
      \r
      \(caption)\r

      """
    let head = """
      --\(boundary)\r
      Content-Disposition: form-data; name="file"; filename="\(name)"\r
      Content-Type: \(type)\r
      \r

      """
    let body =
      Data((caption.isEmpty ? head : text + head).utf8) + data
      + Data("\r\n--\(boundary)--\r\n".utf8)
    return ("multipart/form-data; boundary=\(boundary)", body)
  }
}
