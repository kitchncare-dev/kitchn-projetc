import KitchnCore
import PhotosUI
import SwiftUI
import UniformTypeIdentifiers

/// Photo ou vidéo prête à partir, ou la raison de la refuser.
enum PreparedMedia {
  /// `notice` : vidéo raccourcie, à dire avant l'envoi
  case ready(Attachment, notice: String?)
  case refused(String)

  /// `limits` : `nil` si les vidéos ne sont pas acceptées.
  static func from(_ item: PhotosPickerItem, limits: VideoLimits?) async -> PreparedMedia {
    let types = item.supportedContentTypes
    // Une photo animée (Live Photo) contient aussi une vidéo : elle reste une photo
    let isVideo =
      types.contains { $0.conforms(to: .movie) } && !types.contains { $0.conforms(to: .image) }
    if isVideo {
      let picked = try? await item.loadTransferable(type: PickedVideo.self)
      return await video(picked?.video, limits: limits)
    }
    return await photo(try? await item.loadTransferable(type: Data.self))
  }

  static func from(_ shot: Camera.Shot, limits: VideoLimits?) async -> PreparedMedia {
    switch shot {
    case .photo(let image): await photo(image.jpegData(compressionQuality: 1))
    case .video(let taken): await video(taken, limits: limits)
    }
  }

  private static func photo(_ data: Data?) async -> PreparedMedia {
    guard let data, let reduced = await reducedPhoto(data) else {
      return .refused("Cette photo est illisible. Choisissez-en une autre.")
    }
    return .ready(.photo(UploadedFile(jpeg: reduced)), notice: nil)
  }

  private static func video(_ video: UploadedVideo?, limits: VideoLimits?) async -> PreparedMedia {
    guard let video, let limits else {
      return .refused("Cette vidéo est illisible. Choisissez-en une autre.")
    }
    let notice = limits.shorteningNotice(lasting: await videoDuration(video.url))
    var ready = video
    if notice != nil {
      guard let short = await shortened(video, to: limits.maximumDuration) else {
        return .refused("Cette vidéo n'a pas pu être raccourcie. Raccourcissez-la dans Photos.")
      }
      ready = short
    }
    if let refusal = limits.refusal(of: ready) { return .refused(refusal) }
    return .ready(.video(ready), notice: notice)
  }
}

extension PHPickerFilter {
  static func media(withVideos: Bool) -> PHPickerFilter {
    withVideos ? .any(of: [.images, .videos]) : .images
  }
}

/// Vidéo raccourcie : ce qui en sera envoyé.
struct ShorteningNotice: View {
  let text: String

  var body: some View {
    Label(text, systemImage: "scissors")
      .font(.footnote)
      .foregroundStyle(Color(.inkMuted))
  }
}
