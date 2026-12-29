import Foundation

/// Photo à envoyer. `key` la suit d'un essai à l'autre : elle n'est jamais jointe deux fois.
public struct UploadedFile: Equatable, Identifiable, Sendable {
  public let id: UUID
  public let data: Data
  let name: String
  let type: String
  /// Champs envoyés avec le fichier : texte d'un message, avant ou après les travaux
  private var fields: [Field] = []

  private struct Field: Equatable, Sendable {
    let name: String
    let value: String
  }

  /// Photo déjà réduite en JPEG.
  public init(jpeg data: Data) {
    id = UUID()
    self.data = data
    name = "photo.jpg"
    type = "image/jpeg"
  }

  /// PDF choisi sur l'iPhone ; `nil` au-delà de ce que l'API accepte.
  public init?(pdf data: Data, named name: String) {
    guard data.count <= Self.maxBytes else { return nil }
    id = UUID()
    self.data = data
    // Le nom part dans un en-tête : ni guillemet, ni retour à la ligne
    let name = name.filter { !$0.isNewline && $0 != "\"" }
    self.name = name.isEmpty ? "document.pdf" : name
    type = "application/pdf"
  }

  public static let maxBytes = 10 * 1024 * 1024
  public static let tooLarge = "Ce fichier dépasse 10 Mo. Envoyez un PDF compressé."

  public var isPDF: Bool { type == "application/pdf" }
  var key: String { id.uuidString }

  func captioned(_ text: String) -> UploadedFile { with(field: "body", text) }

  func with(field name: String, _ value: String) -> UploadedFile {
    var copy = self
    if !value.isEmpty { copy.fields.append(Field(name: name, value: value)) }
    return copy
  }

  /// Corps `multipart/form-data` : les champs, puis `file`.
  func multipart(boundary: String) -> (type: String, body: Data) {
    let text = fields.map { field in
      """
      --\(boundary)\r
      Content-Disposition: form-data; name="\(field.name)"\r
      \r
      \(field.value)\r

      """
    }.joined()
    let head = """
      --\(boundary)\r
      Content-Disposition: form-data; name="file"; filename="\(name)"\r
      Content-Type: \(type)\r
      \r

      """
    let body =
      Data((text + head).utf8) + data
      + Data("\r\n--\(boundary)--\r\n".utf8)
    return ("multipart/form-data; boundary=\(boundary)", body)
  }
}
