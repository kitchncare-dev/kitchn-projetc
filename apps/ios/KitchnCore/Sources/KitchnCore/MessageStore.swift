import Foundation

/// Garde sur le téléphone les messages en cours de saisie et ceux qui ne sont pas partis, avec leurs médias. Un dossier
/// par personne, un dossier par demande.
struct MessageStore {
  private struct Saved: Codable, Equatable {
    struct Entry: Codable, Equatable {
      let id: String
      let text: String
      let file: String?
      var notice: String?
      var depositedID: String?
    }

    var draft: Entry?
    var outgoing: [Entry] = []
  }

  private static let index = "messages.json"
  /// Au-delà, tout est effacé : l'API oublie après 8 jours la clé qui évite un double envoi
  private static let maximumAge: TimeInterval = 7 * 24 * 3600

  private let directory: URL

  static let interrupted = "Envoi interrompu. Réessayer n'envoie jamais deux fois."

  /// Ouvre le dossier de cette personne et efface celui des autres.
  init(root: URL, userID: String) {
    let files = FileManager.default
    directory = root.appending(path: userID)
    for other in Self.contents(root) where other.lastPathComponent != userID {
      try? files.removeItem(at: other)
    }
    try? files.createDirectory(at: directory, withIntermediateDirectories: true)
    #if canImport(Darwin)
      var values = URLResourceValues()
      values.isExcludedFromBackup = true
      var folder = root
      try? folder.setResourceValues(values)
    #endif
  }

  func load(now: Date = .now) -> [String: MessageThread] {
    var threads: [String: MessageThread] = [:]
    for folder in Self.contents(directory) {
      let index = folder.appending(path: Self.index)
      let attributes = try? FileManager.default.attributesOfItem(atPath: index.path)
      guard let date = attributes?[.modificationDate] as? Date,
        now.timeIntervalSince(date) < Self.maximumAge,
        let data = try? Data(contentsOf: index),
        let saved = try? JSONDecoder().decode(Saved.self, from: data)
      else {
        try? FileManager.default.removeItem(at: folder)
        continue
      }
      var thread = MessageThread()
      if let draft = saved.draft {
        thread.draft = MessageDraft(
          text: draft.text, attachment: attachment(draft.file, in: folder), notice: draft.notice)
      }
      thread.outgoing = saved.outgoing.map {
        OutgoingMessage(
          id: $0.id, text: $0.text, attachment: attachment($0.file, in: folder),
          depositedID: $0.depositedID, error: Self.interrupted)
      }
      threads[folder.lastPathComponent] = thread
    }
    return threads
  }

  /// N'écrit que ce qui a changé ; une conversation sans rien à garder disparaît du téléphone.
  func save(_ thread: MessageThread, requestID: String) {
    let files = FileManager.default
    let folder = directory.appending(path: requestID)
    guard thread != MessageThread() else {
      try? files.removeItem(at: folder)
      return
    }
    try? files.createDirectory(at: folder, withIntermediateDirectories: true)
    var saved = Saved()
    if thread.draft != MessageDraft() {
      saved.draft = Saved.Entry(
        id: "", text: thread.draft.text, file: write(thread.draft.attachment, in: folder),
        notice: thread.draft.notice)
    }
    saved.outgoing = thread.outgoing.map {
      Saved.Entry(
        id: $0.id, text: $0.text, file: write($0.attachment, in: folder),
        depositedID: $0.depositedID)
    }
    let kept = Set(([saved.draft].compactMap(\.self) + saved.outgoing).compactMap(\.file))
    try? JSONEncoder().encode(saved).write(
      to: folder.appending(path: Self.index), options: .atomic)
    for file in Self.contents(folder)
    where file.lastPathComponent != Self.index && !kept.contains(file.lastPathComponent) {
      try? files.removeItem(at: file)
    }
  }

  func erase() { try? FileManager.default.removeItem(at: directory) }

  private func write(_ attachment: Attachment?, in folder: URL) -> String? {
    let name: String
    switch attachment {
    case .photo(let photo): name = "\(photo.id).jpg"
    case .video(let video): name = "\(video.id).\(video.url.pathExtension)"
    case nil: return nil
    }
    let file = folder.appending(path: name)
    guard !FileManager.default.fileExists(atPath: file.path) else { return name }
    switch attachment {
    case .photo(let photo): try? photo.data.write(to: file, options: .atomic)
    case .video(let video): try? FileManager.default.copyItem(at: video.url, to: file)
    case nil: break
    }
    return name
  }

  private func attachment(_ name: String?, in folder: URL) -> Attachment? {
    guard let name else { return nil }
    let file = folder.appending(path: name)
    if file.pathExtension == "jpg" {
      return (try? Data(contentsOf: file)).map { .photo(UploadedFile(jpeg: $0)) }
    }
    return UploadedVideo(copying: file).map { .video($0) }
  }

  private static func contents(_ folder: URL) -> [URL] {
    (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil))
      ?? []
  }
}
