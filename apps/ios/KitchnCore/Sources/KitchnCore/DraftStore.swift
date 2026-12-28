import Foundation

/// Saisies longues d'une mission (rapport, devis), gardées sur le téléphone : souvent faites sur place, parfois sans
/// réseau. Un dossier par personne, un fichier par saisie.
@MainActor
final class DraftStore {
  private static let maximumAge: TimeInterval = 7 * 24 * 3600

  private let root: URL?
  private var userID: String?
  private var drafts: [String: Data] = [:]

  init(root: URL?) { self.root = root }

  private var folder: URL? { userID.flatMap { root?.appending(path: $0) } }

  /// À la connexion : retrouve les saisies de cette personne et efface celles des autres.
  func open(userID: String, now: Date = .now) {
    guard userID != self.userID else { return }
    self.userID = userID
    drafts = [:]
    guard let root, let folder else { return }
    let files = FileManager.default
    for other in contents(root) where other.lastPathComponent != userID {
      try? files.removeItem(at: other)
    }
    try? files.createDirectory(at: folder, withIntermediateDirectories: true)
    #if canImport(Darwin)
      var values = URLResourceValues()
      values.isExcludedFromBackup = true
      var excluded = root
      try? excluded.setResourceValues(values)
    #endif
    for file in contents(folder) {
      let date = (try? files.attributesOfItem(atPath: file.path))?[.modificationDate] as? Date
      if let date, now.timeIntervalSince(date) < Self.maximumAge {
        drafts[file.lastPathComponent] = try? Data(contentsOf: file)
      } else {
        try? files.removeItem(at: file)
      }
    }
  }

  /// À la déconnexion : rien ne reste sur le téléphone.
  func clear() {
    if let folder { try? FileManager.default.removeItem(at: folder) }
    userID = nil
    drafts = [:]
  }

  func read<Draft: Decodable>(_ key: String) -> Draft? {
    drafts[key].flatMap { try? JSONDecoder().decode(Draft.self, from: $0) }
  }

  func write(_ draft: some Encodable, _ key: String) {
    guard let data = try? JSONEncoder().encode(draft), data != drafts[key] else { return }
    drafts[key] = data
    if let folder { try? data.write(to: folder.appending(path: key), options: .atomic) }
  }

  func remove(_ key: String) {
    drafts[key] = nil
    if let folder { try? FileManager.default.removeItem(at: folder.appending(path: key)) }
  }

  private func contents(_ folder: URL) -> [URL] {
    (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil))
      ?? []
  }
}
