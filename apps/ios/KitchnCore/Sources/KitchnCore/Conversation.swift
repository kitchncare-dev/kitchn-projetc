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

extension APIClient {
  /// `GET /v1/service-requests/{id}/messages` : tout, ou ce qui suit le message `after`
  func conversation(requestID: String, after: String?) async throws(APIError) -> Conversation {
    let query = after.map { [URLQueryItem(name: "after", value: $0)] } ?? []
    return try await send("GET", Self.messages(requestID), query: query).decoded()
  }

  /// `POST /v1/service-requests/{id}/messages` : texte, photo ou les deux. Une vidéo suit une autre route (`Video.swift`).
  func send(message: OutgoingMessage, requestID: String) async throws(APIError) -> Message {
    let path = Self.messages(requestID)
    if case .photo(let photo) = message.attachment {
      return try await send(
        "POST", path, file: photo.captioned(message.text), key: message.id
      ).decoded()
    }
    return try await send("POST", path, body: ["body": message.text], key: message.id).decoded()
  }

  /// `POST /v1/service-requests/{id}/messages/read` : seulement messagerie ouverte à l'écran
  func markRead(requestID: String) async throws(APIError) {
    _ = try await send("POST", "\(Self.messages(requestID))/read")
  }

  /// `GET /v1/service-requests/{id}/messages/unread-count` ; `nil` si le nombre n'a pas pu être lu
  func unreadMessages(requestID: String) async -> Int? {
    let path = "\(Self.messages(requestID))/unread-count"
    let answer: UnreadMessages? = try? await send("GET", path).decoded()
    return answer?.count
  }

  static func messages(_ requestID: String) -> String {
    "v1/service-requests/\(requestID)/messages"
  }
}

private struct UnreadMessages: Decodable {
  let count: Int

  enum CodingKeys: String, CodingKey { case count = "unread_count" }
}

/// Message écrit ici, pas encore confirmé par l'API. Jamais mis en file : il prévient quelqu'un.
struct OutgoingMessage: Equatable, Sendable {
  /// Sert aussi de clé : un nouvel essai n'envoie pas deux fois
  let id = UUID().uuidString
  let text: String
  let attachment: Attachment?
  /// Part de la vidéo déjà déposée, de 0 à 1
  var progress: Double?
  /// Vidéo déposée dont le message n'a pas pu être créé : un nouvel essai ne la renvoie pas
  var depositedID: String?
  /// Raison de l'échec ; absente pendant l'envoi
  var error: String?
}
