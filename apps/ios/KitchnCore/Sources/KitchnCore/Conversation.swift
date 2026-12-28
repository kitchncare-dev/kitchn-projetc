import Foundation

/// Conversation d'une demande (`ConversationDto`).
struct Conversation: Decodable, Equatable, Sendable {
  let isOpen: Bool
  let allowedActions: [String]
  let items: [Message]
  /// Messages de la personne que l'API retient un instant : ils pourraient former un numéro de téléphone
  let held: [Message]
  /// Messages retirés avant d'avoir été lus
  let withdrawn: [String]
  let total: Int
  let unreadCount: Int

  enum CodingKeys: String, CodingKey {
    case items, held, withdrawn, total
    case isOpen = "open"
    case allowedActions = "allowed_actions"
    case unreadCount = "unread_count"
  }
}

struct Message: Decodable, Equatable, Sendable {
  let id: String
  let side: String
  let author: String
  let isMine: Bool
  let text: String?
  let media: StoredMedia?
  let date: Date
  let heldUntil: Date?

  enum CodingKeys: String, CodingKey {
    case id
    case side = "author_side"
    case author = "author_first_name"
    case isMine = "mine"
    case text = "body"
    case media = "photo"
    case date = "created_at"
    case heldUntil = "held_until"
  }
}

/// Conversation d'une demande : chaque côté y accède par sa propre route.
public enum ConversationID: Equatable, Sendable {
  /// Vue par le restaurateur
  case request(String)
  /// Vue par le technicien
  case assignment(String)

  var path: String {
    switch self {
    case .request(let id): "v1/service-requests/\(id)/messages"
    case .assignment(let id): "v1/assignments/\(id)/messages"
    }
  }

  /// Côté de la personne, tel que l'API le nomme (`author_side`)
  var side: String {
    switch self {
    case .request: "CUSTOMER"
    case .assignment: "TECHNICIAN"
    }
  }

  /// Nom du dossier où ses brouillons sont gardés
  var key: String {
    switch self {
    case .request(let id): id
    case .assignment(let id): "assignment-\(id)"
    }
  }
}

extension APIClient {
  /// `GET …/messages` : tout, ou ce qui suit le message `after`
  func messages(_ conversation: ConversationID, after: String?) async throws(APIError)
    -> Conversation
  {
    let query = after.map { [URLQueryItem(name: "after", value: $0)] } ?? []
    return try await send("GET", conversation.path, query: query).decoded()
  }

  /// `POST …/messages` : texte, photo ou les deux. Une vidéo suit une autre route (`Video.swift`).
  func send(message: OutgoingMessage, to conversation: ConversationID) async throws(APIError)
    -> Message
  {
    let path = conversation.path
    if case .photo(let photo) = message.attachment {
      return try await send(
        "POST", path, file: photo.captioned(message.text), key: message.id
      ).decoded()
    }
    return try await send("POST", path, body: ["body": message.text], key: message.id).decoded()
  }

  /// `POST …/messages/read` : seulement messagerie ouverte à l'écran
  func markRead(_ conversation: ConversationID) async throws(APIError) {
    _ = try await send("POST", "\(conversation.path)/read")
  }

  /// `GET …/messages/unread-count` ; `nil` si le nombre n'a pas pu être lu
  func unreadMessages(_ conversation: ConversationID) async -> Int? {
    let path = "\(conversation.path)/unread-count"
    let answer: UnreadMessages? = try? await send("GET", path).decoded()
    return answer?.count
  }
}

private struct UnreadMessages: Decodable {
  let count: Int

  enum CodingKeys: String, CodingKey { case count = "unread_count" }
}
