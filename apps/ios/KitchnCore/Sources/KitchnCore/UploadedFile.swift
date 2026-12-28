import Foundation

/// Photo à envoyer. `key` la suit d'un essai à l'autre : elle n'est jamais jointe deux fois.
public struct UploadedFile: Equatable, Identifiable, Sendable {
  public let id: UUID
  public let data: Data
  let name: String
  let type: String
  /// Champ envoyé avec la photo : texte d'un message, avant ou après les travaux
  private var fieldName = ""
  private var fieldValue = ""

  /// Photo déjà réduite en JPEG.
  public init(jpeg data: Data) {
    id = UUID()
    self.data = data
    name = "photo.jpg"
    type = "image/jpeg"
  }

  var key: String { id.uuidString }

  func captioned(_ text: String) -> UploadedFile { with(field: "body", text) }

  func with(field name: String, _ value: String) -> UploadedFile {
    var copy = self
    copy.fieldName = name
    copy.fieldValue = value
    return copy
  }

  /// Corps `multipart/form-data` : le champ s'il a une valeur, puis `file`.
  func multipart(boundary: String) -> (type: String, body: Data) {
    let text = """
      --\(boundary)\r
      Content-Disposition: form-data; name="\(fieldName)"\r
      \r
      \(fieldValue)\r

      """
    let head = """
      --\(boundary)\r
      Content-Disposition: form-data; name="file"; filename="\(name)"\r
      Content-Type: \(type)\r
      \r

      """
    let body =
      Data((fieldValue.isEmpty ? head : text + head).utf8) + data
      + Data("\r\n--\(boundary)--\r\n".utf8)
    return ("multipart/form-data; boundary=\(boundary)", body)
  }
}
