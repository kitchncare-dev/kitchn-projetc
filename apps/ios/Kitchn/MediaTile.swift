import KitchnCore
import QuickLook
import SwiftUI

/// Rangée de photos et de vidéos ; un appui les ouvre dans la visionneuse du système (zoom, lecture, partage).
struct MediaStrip: View {
  let media: [Media]
  let library: MediaLibrary

  var body: some View {
    ScrollView(.horizontal) {
      HStack(spacing: 8) {
        ForEach(media) { MediaTile(media: $0, library: library, side: 88) }
      }
    }
    .scrollIndicators(.hidden)
  }
}

struct MediaTile: View {
  let media: Media
  let library: MediaLibrary
  let side: CGFloat
  @State private var thumbnail: UIImage?
  @State private var isOpening = false
  @State private var hasFailed = false
  /// Copie ouverte dans la visionneuse, effacée à sa fermeture
  @State private var file: URL?
  @Environment(\.displayScale) private var displayScale

  var body: some View {
    Group {
      switch media.state {
      case .ready:
        Button {
          Task { await open() }
        } label: {
          picture
        }
        // Dans une liste, seule la vignette réagit
        .buttonStyle(.plain)
        .accessibilityLabel(openLabel)
        .quickLookPreview($file)
        .onChange(of: file) { old, new in
          if new == nil, let old { try? FileManager.default.removeItem(at: old) }
        }
        .task { await loadThumbnail() }
      case .preparing: notice("Vidéo en préparation")
      case .failed: notice("Vidéo illisible")
      case .expired: notice(media.isVideo ? "Vidéo effacée" : "Photo effacée")
      }
    }
    .frame(width: side, height: side)
    .background(Color(.ink).opacity(0.08))
    .clipShape(.rect(cornerRadius: 8))
  }

  private var openLabel: String {
    if media.isPDF { return "Ouvrir le document" }
    return media.isVideo ? "Ouvrir la vidéo" : "Ouvrir la photo"
  }

  private var symbol: String {
    if media.isPDF { return "doc.text" }
    return media.isVideo ? "play.fill" : "photo"
  }

  @ViewBuilder private var picture: some View {
    ZStack {
      if let thumbnail {
        Image(uiImage: thumbnail)
          .resizable()
          .scaledToFill()
          .frame(width: side, height: side)
          .overlay { if media.isVideo { PlayMark() } }
      } else if isOpening {
        ProgressView()
      } else if hasFailed {
        Image(systemName: "arrow.clockwise")
      } else {
        Image(systemName: symbol)
      }
    }
    .foregroundStyle(Color(.inkMuted))
    .frame(width: side, height: side)
    .contentShape(.rect)
  }

  private func notice(_ text: String) -> some View {
    Text(text)
      .font(.caption)
      .multilineTextAlignment(.center)
      .foregroundStyle(Color(.inkMuted))
      .padding(4)
  }

  /// D'une vidéo, seulement l'image d'aperçu ; d'un PDF, rien : ils ne se téléchargent qu'à l'ouverture.
  private func loadThumbnail() async {
    guard !media.isPDF, !media.isVideo || media.hasPoster, thumbnail == nil else { return }
    do throws(APIError) {
      let data = try await library.data(media, poster: media.isVideo)
      let pixels = side * displayScale
      thumbnail = await UIImage(data: data)?
        .byPreparingThumbnail(ofSize: CGSize(width: pixels * 2, height: pixels * 2))
      hasFailed = false
    } catch {
      hasFailed = !Task.isCancelled
    }
  }

  private func open() async {
    guard !isOpening else { return }
    isOpening = true
    defer { isOpening = false }
    do {
      let data = try await library.data(media)
      let copy = URL.temporaryDirectory
        .appending(path: "\(UUID().uuidString).\(media.fileExtension)")
      try data.write(to: copy, options: .completeFileProtection)
      file = copy
      hasFailed = false
    } catch {
      hasFailed = true
    }
    if thumbnail == nil { await loadThumbnail() }
  }
}

/// Distingue une vidéo d'une photo.
struct PlayMark: View {
  var body: some View {
    Image(systemName: "play.fill")
      .foregroundStyle(.white)
      .padding(12)
      .background(.black.opacity(0.55), in: .circle)
      .accessibilityHidden(true)
  }
}
